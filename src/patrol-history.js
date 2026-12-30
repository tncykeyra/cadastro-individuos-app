import './patrol-history.css';

const ACTIVE_KEY='cadastro-patrol-active-v2';
const PAUSED_KEY='cadastro-patrol-paused-v2';
const STREET_KEY='cadastro-current-street-v1';
import { startPatrolStreetResolver, stopPatrolStreetResolver, refreshPatrolStreet, getPatrolStreetSnapshot } from './patrol-street-resolver.js';
const RECORD_INTERVAL_MS=30000;
const MAX_SHIFT_MS=12*60*60*1000;
const RETENTION_MS=24*60*60*1000;
let recorderTimer=null;
export function stopPatrolHistoryRecorder(){if(recorderTimer){clearInterval(recorderTimer);recorderTimer=null}}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=value=>value?new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium'}):'—';
const clock=value=>value?new Date(value).toLocaleTimeString('pt-BR'): '—';
function read(key,fallback=null){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
function write(key,value){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))}catch{}}
function currentStreet(){
 const saved=read(STREET_KEY);
 if(saved&&String(saved.street||'').trim())return String(saved.street).trim();
 const node=document.querySelector('#nearbyStreet');
 const value=String(node?.textContent||'').trim();
 return value&&!/aguardando|buscando|gps ativo|identificando|não foi possível|não disponível/i.test(value)?value:'';
}
export function hasActivePatrolShift(userId,cityId){const s=read(ACTIVE_KEY);return Boolean(s?.id&&s.userId===userId&&s.cityId===cityId)}
export function mountPatrolHistory(root,{client,userId,cityId,onError=()=>{}}={}){
 let shift=read(ACTIVE_KEY),paused=Boolean(read(PAUSED_KEY,false)),busy=false,entries=[];
 if(shift&&(shift.userId!==userId||shift.cityId!==cityId)){shift=null;paused=false;write(ACTIVE_KEY,null);write(PAUSED_KEY,null)}
 root.innerHTML=`
 <section class="patrol-history-page">
 <header class="patrol-history-header"><div><p class="patrol-history-eyebrow">REGISTRO DE VIAS E HORÁRIOS</p><h2>Histórico de patrulhamento</h2><p class="patrol-history-subtitle">Registra o nome da via exibido na aba Mapa, a cada 30 segundos. Não coleta nem armazena coordenadas GPS.</p></div><span class="patrol-history-status" id="patrolShiftStatus">ENCERRADO</span></header>
 <div class="patrol-history-controls"><button class="patrol-history-start" id="patrolStart" type="button">▶ INICIAR</button><button class="patrol-history-stop" id="patrolPause" type="button" disabled>Ⅱ PAUSAR</button><button class="patrol-history-stop" id="patrolFinish" type="button" disabled>■ FINALIZAR</button></div>
 <div class="patrol-history-feedback" id="patrolFeedback" role="status" aria-live="polite">Registro parado. Toque em Iniciar para começar.</div>
 <div class="patrol-history-stats"><article><small>Início do turno</small><strong id="patrolStartedAt">—</strong></article><article><small>Registros</small><strong id="patrolPointCount">0</strong></article><article><small>Tempo restante</small><strong id="patrolRemaining">12h</strong></article></div>
 <section class="patrol-history-timeline"><div class="patrol-history-section-title"><h3>Registros das últimas 24 horas</h3><button id="patrolRefresh" type="button">Atualizar</button></div><p class="patrol-history-help">Cada linha contém o horário, a via e o bairro identificados pelo GPS. Não armazena coordenadas. Os registros podem ser excluídos pelo operador.</p><div id="patrolTimeline"><p class="patrol-history-empty">Carregando histórico…</p></div></section>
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
 async function load(){
  await cleanupExpired();
  const {data,error}=await client.from('patrol_sessions').select('id,started_at,ended_at,status').eq('user_id',userId).eq('city_id',cityId).order('started_at',{ascending:false}).limit(100);
  if(error){$('#patrolTimeline').textContent='Não foi possível carregar: '+error.message;return}
  const list=$('#patrolTimeline');list.innerHTML='';
  let total=0;
  for(const session of data||[]){
   const {data:points,error:pointError}=await client.from('patrol_road_entries').select('id,street,neighborhood,recorded_at').eq('session_id',session.id).order('recorded_at',{ascending:true}).limit(1500);
   if(pointError){say('Falha ao carregar registros: '+pointError.message,'error');continue}
   total+=points?.length||0;
   const card=document.createElement('article');card.className='patrol-history-day';
   const head=document.createElement('div');head.className='patrol-history-day-head';
   const title=document.createElement('strong');title.textContent=time(session.started_at)+' — '+(session.ended_at?time(session.ended_at):'em andamento');
   const del=document.createElement('button');del.type='button';del.textContent='Excluir';del.disabled=session.status==='active';
   del.addEventListener('click',async()=>{if(!confirm('Excluir permanentemente este registro de patrulhamento?'))return;del.disabled=true;const result=await client.from('patrol_sessions').delete().eq('id',session.id).eq('user_id',userId).eq('city_id',cityId);if(result.error){say('Não foi possível excluir: '+result.error.message,'error');del.disabled=false;return}say('Registro excluído.','success');await load()});
   head.append(title,del);
   const meta=document.createElement('p');meta.textContent=(points?.length||0)+' registro(s) • '+session.status;
   const ol=document.createElement('ol');ol.className='patrol-history-points';
   for(const p of points||[]){const li=document.createElement('li');const t=document.createElement('time');t.textContent=clock(p.recorded_at);const via=document.createElement('span');via.textContent=[p.street||'Via não identificada',p.neighborhood||''].filter(Boolean).join(' • ');li.append(t,via);ol.append(li)}
   card.append(head,meta,ol);list.append(card);
  }
  if(!list.children.length)list.innerHTML='<p class="patrol-history-empty">Nenhum registro nas últimas 24 horas.</p>';
  $('#patrolPointCount').textContent=String(total);
 }
 async function record(){
  if(!shift||paused||busy)return;
  if(remaining()<=0){await finishShift(true);return}
  const address=getPatrolStreetSnapshot();
  const street=String(address.street||currentStreet()||'').trim();
  const neighborhood=String(address.neighborhood||'').trim();
  if(!street){say('Aguardando a identificação da via pelo GPS. A resolução ocorre independentemente da aba aberta.','warning');return}
  const {error}=await client.from('patrol_road_entries').insert({session_id:shift.id,user_id:userId,city_id:cityId,street:street.slice(0,300),neighborhood:neighborhood.slice(0,200)||null,recorded_at:new Date().toISOString()});
  if(error){say('Não foi possível salvar o registro: '+error.message,'error');return}
  say('Registrado: '+street+' • '+new Date().toLocaleTimeString('pt-BR'),'success');
  await load();
 }
 async function startShift(){
  if(busy||shift)return;busy=true;controls();
  try{
   const startedAt=new Date().toISOString();
   const {data,error}=await client.from('patrol_sessions').insert({user_id:userId,city_id:cityId,started_at:startedAt,status:'active'}).select('id,started_at').single();
   if(error)throw error;
   shift={id:data.id,userId,cityId,startedAt:data.started_at||startedAt};paused=false;saveShift();busy=false;controls();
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
  if(paused){if(recorderTimer){clearInterval(recorderTimer);recorderTimer=null}stopPatrolStreetResolver();say('Registro pausado. Nenhuma via será gravada até retomar.','warning')}
  else{startPatrolStreetResolver();void refreshPatrolStreet().then(()=>record());if(!recorderTimer)recorderTimer=setInterval(()=>{void refreshPatrolStreet().then(()=>record())},RECORD_INTERVAL_MS);say('Registro retomado. Primeira leitura solicitada; próximas em 30 segundos.','success')}
 }
 start.addEventListener('click',startShift);pause.addEventListener('click',togglePause);finish.addEventListener('click',()=>void finishShift());$('#patrolRefresh').addEventListener('click',()=>void load());
 if(shift&&!paused&&remaining()>0){startPatrolStreetResolver();void refreshPatrolStreet().then(()=>record());if(!recorderTimer)recorderTimer=setInterval(()=>{void refreshPatrolStreet().then(()=>record())},RECORD_INTERVAL_MS);}
 if(shift&&remaining()<=0)void finishShift(true);
 controls();void load();
 const ticker=setInterval(()=>{if(!root.isConnected){clearInterval(ticker);return}if(shift){controls();if(remaining()<=0)void finishShift(true)}},1000);
 // O intervalo de gravação continua ativo após desmontar a tela.
  return ()=>{clearInterval(ticker)};
}
