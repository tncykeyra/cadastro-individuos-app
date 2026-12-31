const ABBREVIATIONS = new Map([
  ['av','avenida'],['av.','avenida'],['r','rua'],['r.','rua'],['rod','rodovia'],['rod.','rodovia'],
  ['jd','jardim'],['jd.','jardim'],['vl','vila'],['vl.','vila'],['dr','doutor'],['dr.','doutor'],
  ['sta','santa'],['sto','santo'],[' prof','professor'],[' cel','coronel'],[' ten','tenente'],
  ['ap','apartamento'],['apto','apartamento'],['res','residencial'],['pq','parque'],['pq.','parque']
]);
export function normalizeSearchText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
    .replace(/[ºª°]/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/)
    .filter(Boolean).map(token => ABBREVIATIONS.get(token) || token).join(' ');
}
function levenshtein(a,b) {
  if(a===b)return 0;
  if(!a)return b.length;if(!b)return a.length;
  if(Math.abs(a.length-b.length)>Math.max(2,Math.ceil(Math.max(a.length,b.length)*.45)))return Infinity;
  let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const row=[i];let min=i;for(let j=1;j<=b.length;j++){const v=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));row[j]=v;min=Math.min(min,v);}if(min>Math.max(2,Math.ceil(Math.max(a.length,b.length)*.45)))return Infinity;prev=row;}
  return prev[b.length];
}
export function scoreSearchMatch(query, fields) {
  const q=normalizeSearchText(query);if(!q)return {score:0,matched:false,reason:''};
  const hay=normalizeSearchText((Array.isArray(fields)?fields:[fields]).filter(v=>v!==null&&v!==undefined).join(' '));
  if(!hay)return {score:0,matched:false,reason:''};
  const tokens=q.split(' '), words=hay.split(' ');
  let score=0, matched=0;
  for(const token of tokens){
    let best=0,kind='';
    for(const word of words){
      let value=0,why='';
      if(word===token){value=100;why='termo exato';}
      else if(word.startsWith(token)||token.startsWith(word)&&word.length>=3){value=82;why='termo parcial';}
      else if(word.includes(token)){value=72;why='trecho correspondente';}
      else {const distance=levenshtein(token,word);const threshold=token.length>=7?2:1;if(distance<=threshold){value=62-distance*8;why='grafia aproximada';}}
      if(value>best){best=value;kind=why;}
    }
    if(best){matched++;score+=best;}
  }
  const coverage=matched/tokens.length;
  const exactPhrase=hay.includes(q);
  if(exactPhrase)score+=20;
  score=Math.round(score/tokens.length*coverage);
  return {score,matched:matched===tokens.length,coverage,reason:exactPhrase?'expressão encontrada':matched===tokens.length?'termos correspondentes':matched? 'correspondência parcial':'',};
}
export function getRecordSearchFields(record, entity='people') {
  if(entity==='people') return [
    record?.full_name, record?.alias, record?.cpf_digits, record?.rg, record?.registration,
    record?.address_primary, record?.address_secondary, ...(Array.isArray(record?.additional_addresses)?record.additional_addresses:[]),
    record?.notes, record?.occurrence_notes, record?.occurrence_reference, record?.characteristics
  ];
  return [record?.plate,record?.make,record?.model,record?.color,record?.owner_name,record?.address,record?.notes];
}
export function isDirectSearchMatch(query, fields) {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return false;
  const values = (Array.isArray(fields) ? fields : [fields]).flat(Infinity)
    .filter(value => value !== null && value !== undefined && String(value).trim());
  const normalizedValues = values.map(normalizeSearchText).filter(Boolean);
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  const numericQuery = String(query ?? '').replace(/\\D/g, '');
  return normalizedValues.some(value => value.includes(normalizedQuery) ||
    tokens.every(token => value.split(' ').some(word => word.includes(token)))) ||
    (numericQuery.length >= 2 && values.some(value => String(value).replace(/\\D/g, '').includes(numericQuery)));
}
export function selectSearchPage(records, query, getFields, { serverPaged = false, total = 0 } = {}) {
  const source = Array.isArray(records) ? records : [];
  const items = serverPaged ? source : rankSearchRecords(source, query, getFields);
  return { items, total: serverPaged ? Number(total) || 0 : items.length };
}
export function rankSearchRecords(records, query, getFields) {
  return (records||[]).map((record,index)=>{
    const fields=getFields(record);
    const direct=isDirectSearchMatch(query,fields);
    return {record,index,...(direct?{score:120,matched:true,coverage:1,reason:'correspondência direta'}:scoreSearchMatch(query,fields))};
  }).filter(item=>item.score>=38 && item.coverage>=0.5)
    .sort((a,b)=>b.score-a.score||a.index-b.index)
    .map(({record,score,reason})=>({...record,__searchScore:score,__searchReason:reason}));
}
export function suggestSearchTerms(query, records, getFields, limit=3) {
  const ranked=rankSearchRecords(records,query,getFields);
  return ranked.slice(0,limit).map(item=>({label:getFields(item).filter(Boolean)[0]||'',score:item.__searchScore,reason:item.__searchReason}))
    .filter(item=>item.label);
}
