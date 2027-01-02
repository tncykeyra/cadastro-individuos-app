const text = value => String(value ?? '').trim();
const hasAddress = record => record.__kind === 'vehicles' ? true : Boolean(text(record.address_primary || record.street || record.address_text));
const hasPhoto = record => Boolean(text(record.photo_path || record.photo_url || record.photo || record.cover_photo_path) || Number(record.photo_count || record.photos_count) > 0);
const dateValue = value => { const time=Date.parse(value || ''); return Number.isFinite(time)?time:0; };

const DISMISSED_DUPLICATES_STORAGE_KEY = 'cadastro-quality:not-duplicate:v1';
// WebView/ambientes restritos podem lançar SecurityError ao consultar o getter.
const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const normalizeIdentity = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
const duplicateRecordIdentity = record => {
 const kind=record.__kind||record.entity||'people';
 const id=text(record.id);
 if(id)return kind+':id:'+id;
 const document=kind==='vehicles' ? normalizeIdentity(record.plate) : normalizeIdentity(record.cpf_digits||record.cpf||record.full_name);
 return kind+':value:'+document;
};
export function duplicateReviewPairKey(left, right) {
 const identities=[duplicateRecordIdentity(left),duplicateRecordIdentity(right)].sort();
 return identities[0]+'::'+identities[1];
}
export function loadDismissedDuplicatePairs(storage) {
  if (storage === undefined) storage = defaultStorage();
 try {
  const raw=storage?.getItem?.(DISMISSED_DUPLICATES_STORAGE_KEY);
  const parsed=raw?JSON.parse(raw):[];
  return new Set(Array.isArray(parsed)?parsed.filter(value=>typeof value==='string'):(parsed&&typeof parsed==='object'?Object.keys(parsed).filter(key=>parsed[key]===true):[]));
 } catch { return new Set(); }
}
export function markDuplicatePairNotDuplicate(left, right, storage) {
 if (storage === undefined) storage = defaultStorage();
 const key=duplicateReviewPairKey(left,right);
 try {
  const decisions=loadDismissedDuplicatePairs(storage);
  decisions.add(key);
  storage?.setItem?.(DISMISSED_DUPLICATES_STORAGE_KEY,JSON.stringify([...decisions]));
  return key;
 } catch { throw new Error('Não foi possível salvar a decisão neste dispositivo. Verifique o armazenamento do aplicativo.'); }
}
export function filterDismissedDuplicatePairs(pairs=[], storage) {
 if (storage === undefined) storage = defaultStorage();
 const decisions=loadDismissedDuplicatePairs(storage);
 return (pairs||[]).filter(pair=>!decisions.has(duplicateReviewPairKey(pair.left,pair.right)));
}
export function removeDuplicatePairFromQualityResult(result, left, right) {
 if(!result)return result;
 const key=duplicateReviewPairKey(left,right);
 const duplicatePairs=(result.duplicatePairs||[]).filter(pair=>duplicateReviewPairKey(pair.left,pair.right)!==key);
 const activeIds=new Set(duplicatePairs.flatMap(pair=>[duplicateRecordIdentity(pair.left),duplicateRecordIdentity(pair.right)]));
 const duplicates=(result.issues?.duplicates||[]).filter(record=>activeIds.has(duplicateRecordIdentity(record)));
 const issues={...result.issues,duplicates};
 return {...result,issues,duplicatePairs,counts:{...result.counts,duplicates:duplicates.length}};
}
export function calculateCadastroQuality(people=[], vehicles=[], now=Date.now()) {
 const records=[...(people||[]).map(record=>({...record,__kind:'people'})),...(vehicles||[]).map(record=>({...record,__kind:'vehicles'}))];
 const issues={noPhoto:[],noAddress:[],missingEssential:[],duplicates:[],stale:[]};
 for(const record of records){
  if(!hasPhoto(record))issues.noPhoto.push(record);
  if(!hasAddress(record))issues.noAddress.push(record);
  const missing=record.__kind==='people'
   ? !text(record.full_name)||(!text(record.cpf_digits)&&!text(record.rg))
   : !text(record.plate)||(!text(record.make)&&!text(record.model));
  if(missing)issues.missingEssential.push(record);
  const updated=dateValue(record.updated_at||record.created_at);
  if(updated>0&&now-updated>365*24*60*60*1000)issues.stale.push(record);
 }
 const groups=new Map();
 for(const record of records){
  const key=record.__kind==='people'
   ? (text(record.cpf_digits).replace(/\D/g,'') || text(record.full_name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim())
   : text(record.plate).replace(/[^a-z0-9]/gi,'').toUpperCase();
  if(key){const group=groups.get(record.__kind+':'+key)||[];group.push(record);groups.set(record.__kind+':'+key,group);}
 }
 const allPairs=[];
 for(const group of groups.values())if(group.length>1){
  for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++)allPairs.push({entity:group[i].__kind,left:group[i],right:group[j]});
 }
 const duplicatePairs=filterDismissedDuplicatePairs(allPairs);
 const activeRecords=new Map();
 for(const pair of duplicatePairs){activeRecords.set(duplicateRecordIdentity(pair.left),pair.left);activeRecords.set(duplicateRecordIdentity(pair.right),pair.right);}
 issues.duplicates.push(...activeRecords.values());
 return {total:records.length,issues,duplicatePairs,counts:Object.fromEntries(Object.entries(issues).map(([key,value])=>[key,value.length])),complete:records.length>0};
}
export function filterCadastroQuality(result, issue='all') {
 if(!result)return [];
 return issue==='all'?Object.values(result.issues).flat().filter((record,index,array)=>array.findIndex(item=>item.__kind===record.__kind&&item.id===record.id)===index):result.issues[issue]||[];
}

/** Busca os registros de qualidade em páginas limitadas, respeitando o limite do PostgREST. */
export async function fetchCadastroQualityRows(client, entity, cityId, { pageSize = 750, maxRows = 50000 } = {}) {
 if (!client || !['people','vehicles'].includes(entity) || !cityId) throw new Error('Parâmetros inválidos para análise de qualidade.');
 const columns = entity === 'people'
  ? 'id,full_name,cpf_digits,rg,address_primary,photo_path,created_at,updated_at'
  : 'id,plate,make,model,photo_path,created_at,updated_at';
 const rows = [];
 for (let from = 0; from < maxRows; from += pageSize) {
  const to = Math.min(from + pageSize - 1, maxRows - 1);
  const { data, error } = await client.from(entity).select(columns)
   .is('archived_at', null).eq('city_id', cityId)
   .order('id', { ascending: true }).range(from, to);
  if (error) throw error;
  const page = data || [];
  rows.push(...page);
  if (page.length < pageSize) return { rows, truncated: false };
 }
 return { rows, truncated: true };
}

/** Executa cada fonte de forma independente: uma falha não elimina os dados da outra. */
export async function fetchCadastroQualitySources(client, cityId, options = {}) {
 const [peopleResult, vehiclesResult] = await Promise.allSettled([
  fetchCadastroQualityRows(client, 'people', cityId, options),
  fetchCadastroQualityRows(client, 'vehicles', cityId, options),
 ]);
 const people = peopleResult.status === 'fulfilled' ? peopleResult.value : { rows: [], truncated: false };
 const vehicles = vehiclesResult.status === 'fulfilled' ? vehiclesResult.value : { rows: [], truncated: false };
 const errors = [];
 for (const [source, result] of [['people', peopleResult], ['vehicles', vehiclesResult]]) {
  if (result.status === 'rejected') {
   const error = result.reason || {};
   errors.push({ source, code: String(error.code || error.status || 'UNKNOWN'), message: String(error.message || 'Consulta não concluída').slice(0, 180) });
  }
 }
 return { people, vehicles, errors, partial: errors.length > 0, truncated: Boolean(people.truncated || vehicles.truncated) };
}
