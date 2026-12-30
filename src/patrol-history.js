import './patrol-history.css';

const ACTIVE_KEY='cadastro-patrol-active-v2';
const PAUSED_KEY='cadastro-patrol-paused-v2';
import { startPatrolStreetResolver, stopPatrolStreetResolver, refreshPatrolStreet, getPatrolStreetSnapshot } from './patrol-street-resolver.js';
import { setPatrolLocationRecording } from './patrol-location.js';
import { syncPendingPatrolEvents } from './patrol-background-sync.js';
import { findNearbyPatrolLandmark } from './patrol-landmarks.js';
import { hasPatrolStreetChanged } from './patrol-road-change.js';
import { mountPatrolHistoryMap } from './patrol-history-map.js';
import { savePatrolReference, loadPatrolRoadEntries } from './patrol-reference-data.js';
import { matchesPatrolHistoryQuery, comparePatrolSessionOrder } from './patrol-history-filters.js';
const RECORD_INTERVAL_MS=5000;
const MAX_SHIFT_MS=12*60*60*1000;
const RETENTION_MS=24*60*60*1000;
let recorderTimer=null;
export function stopPatrolHistoryRecorder(){if(recorderTimer){clearInterval(recorderTimer);recorderTimer=null}}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=value=>value?new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium'}):'—';
const clock=value=>value?new Date(value).toLocaleTimeString('pt-BR'): '—';
function read(key,fallback=null){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
function write(key,value){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))}catch{}}
function sanitizeHistoryText(value){return String(value??'').replace(/(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]?\s*-?\d+(?:\.\d+)?/gi,'').replace(/-?\d{1,3}\.\d{4,}\s*[,;/]\s*-?\d{1,3}\.\d{4,}/g,'').replace(/\s{2,}/g,' ').trim()}
export function hasActivePatrolShift(userId,cityId){const s=read(ACTIVE_KEY);return Boolean(s?.id&&s.userId===userId&&s.cityId===cityId)}
export function mountPatrolHistory(root,{client,userId,cityId,onError=()=>{}}={}){
 let shift=read(ACTIVE_KEY),paused=Boolean(read(PAUSED_KEY,false)),busy=false,recording=false,entries=[],lastRecordedStreet=null;
 const backgroundReferenceCache=new Map();
 if(shift&&(shift.userId!==userId||shift.cityId!==cityId)){shift=null;paused=false;write(ACTIVE_KEY,null);write(PAUSED_KEY,null)}
 root.innerHTML=`
 <section class="patrol-history-page">
 <header class="patrol-history-header"><div><p class="patrol-history-eyebrow">REGISTRO DE VIAS E HORÁRIOS</p><h2>Histórico de patrulhamento</h2><p class="patrol-history-subtitle">Identifica via, bairro e referência pelo GPS. Permite anotar referências e reabrir o trajeto no mapa.</p></div><span class="patrol-history-status" id="patrolShiftStatus">ENCERRADO</span></header>
 <div class="patrol-history-controls"><button class="patrol-history-start" id="patrolStart" type="button">▶ INICIAR</button><button class="patrol-history-stop" id="patrolPause" type="button" disabled>Ⅱ PAUSAR</button><button class="patrol-history-stop" id="patrolFinish" type="button" disabled>■ FINALIZAR</button></div>
 <div class="patrol-history-feedback" id="patrolFeedback" role="status" aria-live="polite">Registro parado. Toque em Iniciar para começar.</div>
 <div class="patrol-history-stats"><article><small>Início do turno</small><strong id="patrolStartedAt">—</strong></article><article><small>Registros</small><strong id="patrolPointCount">0</strong></article><article><small>Tempo restante</small><strong id="patrolRemaining">12h</strong></article></div>
 <section class="patrol-history-timeline"><div class="patrol-history-section-title"><h3>Registros das últimas 24 horas</h3><div class="patrol-history-day-actions"><button id="patrolCopy" type="button">Copiar histórico completo</button><button id="patrolRefresh" type="button">Atualizar</button></div></div><p class="patrol-history-help">Cada linha contém horário, via, bairro e referência textual. No PWA, eventos recebidos enquanto o navegador executa ficam em fila local e são sincronizados quando a página retorna; durante suspensão ou fechamento, o navegador pode deixar de coletar GPS. No APK Android, o serviço em primeiro plano mantém uma fila local durável e sincroniza vias, horários e referências quando o app reabre. O Android ainda pode interromper o serviço por força de parada, reinicialização do aparelho, revogação de permissões ou restrições de bateria.</p><div class="patrol-history-filters"><label for="patrolSearch">Buscar via, bairro ou referência</label><input id="patrolSearch" type="search" autocomplete="off" placeholder="Ex.: Avenida, Centro, praça…"><label for="patrolSort">Ordenar turnos</label><select id="patrolSort"><option value="newest">Mais recentes primeiro</option><option value="oldest">Mais antigos primeiro</option></select><p id="patrolFilterSummary" class="patrol-history-filter-summary" aria-live="polite"></p></div><div id="patrolTimeline"><p class="patrol-history-empty">Carregando histórico…</p></div></section>
 </section>`;
 const $=selector=>root.querySelector(selector);
 const feedback=$('#patrolFeedback'),start=$('#patrolStart'),pause=$('#patrolPause'),finish=$('#patrolFinish'),status=$('#patrolShiftStatus');
 const say=(message,type='info')=>{feedback.textContent=message;feedback.dataset.type=type};
 const saveShift=()=>{write(ACTIVE_KEY,shift);write(PAUSED_KEY,paused)};
 const remaining=()=>Math.max(0,MAX_SHIFT_MS-(Date.now()-Date.parse(shift.startedAt)));
 function controls(){
  const active=Boolean(shift);start.disabled=busy||active;pause.disabled=busy||!active;finish.disabled=busy||!active;
  pause.textContent=paused?'▶ RETOMAR':'Ⅱ PAUSAR';
  status.textContent=!active?'ENCERRADO':paused?'PAUSADO':'EM REGISTRO';status.dataset.active=String(active&&!paused);
  $('#patrolStartedAt').textContent=active?time(shift.startedAt):'—';
  $('#patrolRemaining').textContent=active?Math.floor(remaining()/3600000)+'h '+Math.floor((remaining()%3600000)/60000)+'min':'12h';
 }
 async function cleanupExpired(){
  const cutoff=new Date(Date.now()-RETENTION_MS).toISOString();
  const {error}=await client.from('patrol_sessions').delete().eq('user_id',userId).eq('city_id',cityId).neq('status','active').lt('started_at',cutoff);
  if(error)console.warn('Retenção de 24h não aplicada:',error.message);
 }
 function applyHistoryFilters(){
  const list=$('#patrolTimeline');
  const query=String($('#patrolSearch')?.value||'').trim().toLocaleLowerCase('pt-BR');
  const direction=$('#patrolSort')?.value==='oldest'?'oldest':'newest';
  const cards=[...list.querySelectorAll('.patrol-history-day')].sort((a,b)=>comparePatrolSessionOrder(a.dataset.startedAt,b.dataset.startedAt,direction));
  for(const card of cards){card.hidden=!matchesPatrolHistoryQuery(card.textContent,query);list.append(card)}
  const visible=cards.filter(card=>!card.hidden).length;
  let empty=$('#patrolFilterEmpty');
  if(!empty){empty=document.createElement('p');empty.id='patrolFilterEmpty';empty.className='patrol-history-empty';list.append(empty)}
  empty.hidden=visible>0;
  empty.textContent=cards.length?'Nenhum turno contém esse texto.':'Nenhum registro nas últimas 24 horas.';
  $('#patrolFilterSummary').textContent=query?visible+' de '+cards.length+' turno(s) correspondente(s).':visible+' turno(s) exibido(s).';
 }
 async function load(){
  await cleanupExpired();
  const {data,error}=await client.from('patrol_sessions').select('id,started_at,ended_at,status').eq('user_id',userId).eq('city_id',cityId).order('started_at',{ascending:false}).limit(100);
  if(error){$('#patrolTimeline').textContent='Não foi possível carregar: '+error.message;return}
  const list=$('#patrolTimeline');list.innerHTML='';
  entries=[];
  let total=0;
  for(const session of data||[]){
   const {data:points,error:pointError}=await loadPatrolRoadEntries(client,session.id);
   if(pointError){say('Falha ao carregar registros: '+pointError.message,'error');continue}
   total+=points?.length||0;
   const safePoints=(points||[]).map(p=>({id:p.id,street:sanitizeHistoryText(p.street)||'Via não identificada',neighborhood:sanitizeHistoryText(p.neighborhood),reference:sanitizeHistoryText(p.reference),recorded_at:p.recorded_at}));
   entries.push({started_at:session.started_at,ended_at:session.ended_at,status:session.status,points:safePoints});
   if(shift&&session.id===shift.id&&safePoints.length)lastRecordedStreet=[safePoints[safePoints.length-1].street,safePoints[safePoints.length-1].neighborhood,safePoints[safePoints.length-1].reference].join('|');
   const card=document.createElement('article');card.className='patrol-history-day';card.dataset.startedAt=String(Date.parse(session.started_at)||0);
   const head=document.createElement('div');head.className='patrol-history-day-head';
   const title=document.createElement('strong');title.textContent=time(session.started_at)+' — '+(session.ended_at?time(session.ended_at):'em andamento');
   const del=document.createElement('button');del.type='button';del.textContent='Excluir';del.disabled=session.status==='active';
   del.addEventListener('click',async()=>{if(!confirm('Excluir permanentemente este registro de patrulhamento?'))return;del.disabled=true;const result=await client.from('patrol_sessions').delete().eq('id',session.id).eq('user_id',userId).eq('city_id',cityId);if(result.error){say('Não foi possível excluir: '+result.error.message,'error');del.disabled=false;return}say('Registro excluído.','success');await load()});
   head.append(title,del);
   const meta=document.createElement('p');meta.textContent=(points?.length||0)+' registro(s) • '+session.status;
   const ol=document.createElement('ol');ol.className='patrol-history-points';
   for(const p of safePoints){const li=document.createElement('li');const t=document.createElement('time');t.textContent=clock(p.recorded_at);const via=document.createElement('span');via.textContent=[p.street,p.neighborhood,p.reference?'referência: '+p.reference:''].filter(Boolean).join(' — ');const actions=document.createElement('div');actions.className='patrol-history-point-actions';const edit=document.createElement('button');edit.type='button';edit.textContent=p.reference?'Editar referência':'Anotar referência';edit.addEventListener('click',async()=>{const value=prompt('Informe a referência deste ponto do patrulhamento:',p.reference||'');if(value===null)return;const reference=sanitizeHistoryText(value).slice(0,300);const saved=await savePatrolReference(client,{entryId:p.id,userId,cityId,reference});if(saved.error){say('Não foi possível atualizar a referência: '+saved.error.message,'error');return}say('Referência atualizada no histórico.','success');await load()});actions.append(edit);li.append(t,via,actions);ol.append(li)}
   const mapButton=document.createElement('button');mapButton.type='button';mapButton.className='patrol-history-open-map';mapButton.textContent='Abrir trajeto e referências';const mapPanel=document.createElement('div');mapPanel.className='patrol-history-map';mapPanel.hidden=true;mapButton.addEventListener('click',()=>{mapPanel.hidden=!mapPanel.hidden;if(!mapPanel.hidden){mapPanel.innerHTML='';mountPatrolHistoryMap(mapPanel,safePoints)}});
   card.append(head,meta,mapButton,mapPanel,ol);list.append(card);
  }
  applyHistoryFilters();
  $('#patrolPointCount').textContent=String(total);
 }
 async function syncBackgroundQueue(sessionId=shift?.id){
  return syncPendingPatrolEvents({client,sessionId,userId,cityId,resolveReference:async event=>{
   const key=Math.round(Number(event.lat)*1000)+':'+Math.round(Number(event.lng)*1000);
   if(backgroundReferenceCache.has(key))return backgroundReferenceCache.get(key);
   const landmark=await findNearbyPatrolLandmark({lat:event.lat,lng:event.lng});
   const value=landmark?.name||'';backgroundReferenceCache.set(key,value);return value;
  }});
 }
 async function record(){
  if(!shift||paused||busy||recording)return;
  if(remaining()<=0){await finishShift(true);return}
  recording=true;
  try{
   // A fila pode levar vários segundos por causa do limite do Nominatim.
   // A gravação da via atual não pode aguardar a geocodificação de eventos antigos.
   void syncBackgroundQueue(shift.id).then(result=>{if(result.synced&&!recording)void load()}).catch(error=>console.warn('Sincronização da fila será repetida:',error));
   const address=getPatrolStreetSnapshot();
   const street=String(address.street||'').trim();
   const neighborhood=sanitizeHistoryText(address.neighborhood).trim();
   const reference=sanitizeHistoryText(address.reference).trim();
   if(!street)return;
   const signature=[street,neighborhood,reference].join('|');
   if(!hasPatrolStreetChanged(lastRecordedStreet,signature))return;
   const {error}=await client.from('patrol_road_entries').insert({session_id:shift.id,user_id:userId,city_id:cityId,street:street.slice(0,300),neighborhood:neighborhood.slice(0,200)||null,reference:reference.slice(0,300)||null,recorded_at:new Date().toISOString()});
   if(error){say('Não foi possível salvar o registro: '+error.message,'error');return}
   lastRecordedStreet=signature;
   say('Novo ponto registrado: '+[street,neighborhood,reference?'próximo a '+reference:''].filter(Boolean).join(' — ')+' • '+new Date().toLocaleTimeString('pt-BR'),'success');
   await load();
  }finally{recording=false}
 }
 async function startShift(){
  if(busy||shift)return;busy=true;controls();
  try{
   const startedAt=new Date().toISOString();
   const {data,error}=await client.from('patrol_sessions').insert({user_id:userId,city_id:cityId,started_at:startedAt,status:'active'}).select('id,started_at').single();
   if(error)throw error;
   shift={id:data.id,userId,cityId,startedAt:data.started_at||startedAt};paused=false;lastRecordedStreet='';saveShift();await setPatrolLocationRecording(true,shift.id);busy=false;controls();
   say('GPS iniciado. Identificando a primeira via, independentemente da aba aberta.','success');
   startPatrolStreetResolver();
   await refreshPatrolStreet();
   await record();
   if(!recorderTimer)recorderTimer=setInterval(()=>void record(),RECORD_INTERVAL_MS);
   await load();
  }catch(error){say('Não foi possível iniciar: '+(error.message||'erro desconhecido'),'error');onError(error.message||'Falha ao iniciar histórico.')}
  finally{busy=false;controls()}
 }
 async function finishShift(auto=false){
  if(!shift||busy)return;busy=true;controls();
  const current=shift;
  try{
   if(recorderTimer){clearInterval(recorderTimer);recorderTimer=null}
   stopPatrolStreetResolver();
   const {error}=await client.from('patrol_sessions').update({status:'completed',ended_at:new Date().toISOString()}).eq('id',current.id).eq('user_id',userId);
   if(error)throw error;
   shift=null;paused=false;saveShift();say(auto?'Limite de 12 horas atingido. Registro finalizado automaticamente.':'Patrulhamento finalizado.','success');await load();
  }catch(error){say('Falha ao finalizar: '+(error.message||''),'error');onError(error.message||'Falha ao finalizar.')}
  finally{busy=false;controls()}
 }
 function togglePause(){
  if(!shift||busy)return;
  paused=!paused;saveShift();controls();
  if(paused){void setPatrolLocationRecording(false);if(recorderTimer){clearInterval(recorderTimer);recorderTimer=null}stopPatrolStreetResolver();say('Registro pausado. Nenhuma via será gravada até retomar.','warning')}
  else{void setPatrolLocationRecording(true,shift.id);lastRecordedStreet=null;startPatrolStreetResolver();void refreshPatrolStreet().then(async()=>{await primeLastRecordedStreet();await record();if(!recorderTimer)recorderTimer=setInterval(()=>void record(),RECORD_INTERVAL_MS)});say('Registro retomado. Verificação da via a cada cinco segundos.','success')}
 }
 async function primeLastRecordedStreet(){
  if(!shift)return;
  const {data,error}=await client.from('patrol_road_entries').select('street,neighborhood,reference').eq('session_id',shift.id).order('recorded_at',{ascending:false}).limit(1);
  if(!error)lastRecordedStreet=data?.[0]?.street?[data[0].street,data[0].neighborhood,data[0].reference].join('|'):'';
 }
 async function copyHistory(){
  const lines=['HISTÓRICO DE PATRULHAMENTO'];
  for(const session of entries){
   lines.push('',`Turno: ${time(session.started_at)} — ${session.ended_at?time(session.ended_at):'em andamento'} (${session.status})`);
   for(const point of session.points)lines.push(`${clock(point.recorded_at)} | ${[point.street,point.neighborhood,point.reference?'próximo a '+point.reference:''].filter(Boolean).join(' — ')}`);
  }
  const content=lines.join('\n');
  try{
   if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(content);
   else{const area=document.createElement('textarea');area.value=content;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();const copied=document.execCommand('copy');area.remove();if(!copied)throw new Error('A cópia não foi autorizada pelo navegador.')}
   say('Histórico completo copiado. O texto contém horários, vias, bairros e pontos de referência.','success');
  }catch(error){say('Não foi possível copiar o histórico: '+(error.message||''),'error')}
 }
 start.addEventListener('click',startShift);pause.addEventListener('click',togglePause);finish.addEventListener('click',()=>void finishShift());$('#patrolRefresh').addEventListener('click',()=>void load());$('#patrolCopy').addEventListener('click',copyHistory);$('#patrolSearch').addEventListener('input',applyHistoryFilters);$('#patrolSort').addEventListener('change',applyHistoryFilters);
 if(shift&&!paused&&remaining()>0){void setPatrolLocationRecording(true,shift.id);startPatrolStreetResolver();void refreshPatrolStreet().then(async()=>{await primeLastRecordedStreet();await record();if(!recorderTimer)recorderTimer=setInterval(()=>void record(),RECORD_INTERVAL_MS)});}
 if(shift&&remaining()<=0)void finishShift(true);
 controls();void load();void syncBackgroundQueue().then(result=>{if(result.synced)void load()});
 const retryPending=()=>{if(document.visibilityState==='visible')void syncBackgroundQueue().then(result=>{if(result.synced)void load()})};
 window.addEventListener('online',retryPending);document.addEventListener('visibilitychange',retryPending);
 const ticker=setInterval(()=>{if(!root.isConnected){clearInterval(ticker);window.removeEventListener('online',retryPending);document.removeEventListener('visibilitychange',retryPending);return}if(shift){controls();if(remaining()<=0)void finishShift(true)}},1000);
 // A fila textual sincroniza quando a rede retorna ou a página volta ao primeiro plano.
 return ()=>{clearInterval(ticker);window.removeEventListener('online',retryPending);document.removeEventListener('visibilitychange',retryPending)};
}
