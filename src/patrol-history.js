import { Capacitor, registerPlugin } from '@capacitor/core';
import { startPatrolLocation, stopPatrolLocation, subscribePatrolLocation } from './patrol-location.js';
import './patrol-history.css';

const ACTIVE_KEY = 'cadastro-patrol-active-v1';
// Coleta no padrão de um logger: grava por tempo OU por deslocamento.
const MIN_RECORD_INTERVAL_MS = 30000;
const MAX_SHIFT_DURATION_MS = 12 * 60 * 60 * 1000;
const HISTORY_RETENTION_MS = 24 * 60 * 60 * 1000;
const MIN_RECORD_DISTANCE_METERS = 15;
const MAX_ACCEPTED_ACCURACY_METERS = 50;
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
let leafletPromise;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const localTime = value => value ? new Date(value).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'medium' }) : '—';
const metersBetween = (a,b) => {
  const rad = value => value * Math.PI / 180;
  const dLat = rad(b.lat-a.lat), dLng = rad(b.lng-a.lng);
  const x = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
};
function readActiveShift() {
  try { return JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null'); } catch { return null; }
}
function saveActiveShift(value) {
  try { if (value) localStorage.setItem(ACTIVE_KEY, JSON.stringify(value)); else localStorage.removeItem(ACTIVE_KEY); } catch {}
}
export function hasActivePatrolShift(userId, cityId) {
  const shift = readActiveShift();
  return Boolean(shift?.id && shift.userId === userId && shift.cityId === cityId);
}
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve,reject) => {
    if (!document.querySelector('[data-patrol-history-css]')) {
      const link=document.createElement('link'); link.rel='stylesheet'; link.href=LEAFLET_CSS; link.dataset.patrolHistoryCss=''; document.head.append(link);
    }
    let script=document.querySelector('[data-patrol-history-js]');
    if (!script) { script=document.createElement('script'); script.src=LEAFLET_JS; script.async=true; script.dataset.patrolHistoryJs=''; document.head.append(script); }
    script.addEventListener('load',()=>window.L?resolve(window.L):reject(new Error('Biblioteca do mapa indisponível.')),{once:true});
    script.addEventListener('error',()=>reject(new Error('Não foi possível carregar o mapa.')),{once:true});
  });
  return leafletPromise;
}
function normalizeAddress(data) {
  const a=data?.address||{};
  return {
    street:a.road||a.pedestrian||a.residential||a.footway||a.path||a.neighbourhood||'',
    neighborhood:a.neighbourhood||a.suburb||a.quarter||a.city_district||a.borough||a.district||''
  };
}

export function mountPatrolHistory(root,{client,userId,cityId,onError=()=>{}}={}) {
  let activeShift=readActiveShift();
  if (activeShift && (activeShift.userId!==userId || activeShift.cityId!==cityId)) activeShift=null;
  let map=null,routeLine=null,deviceMarker=null,disposed=false,lastSavedPoint=null,lastAddress={street:'',neighborhood:''},livePoints=[],sessionsForDeletion=[],followLiveMap=true,lastDevicePosition=null;
  let lastGeocodeAt=0,lastGeocodePoint=null,lastGeocodePromise=null,lastSavedAt=0,lastHourlyBucket=null;
  // Estado do turno: distância acumulada e geocodificação da fila nativa.
  let totalDistanceMeters=0,lastQueueGeocodeAt=0;
  let unsubscribe=()=>{},flushTimer=null,positionStatus='stopped',busy=false,saveInProgress=false,flushInProgress=false;
  root.innerHTML=`
    <section class="patrol-history-page">
      <header class="patrol-history-header">
        <div><p class="patrol-history-eyebrow">REGISTRO INDIVIDUAL POR TURNO</p><h2>Histórico de patrulhamento</h2><p class="patrol-history-subtitle">O GPS permanece disponível para o mapa. O histórico registra somente durante o turno iniciado manualmente.</p></div>
        <span class="patrol-history-status" id="patrolShiftStatus">ENCERRADO</span>
      </header>
      <div class="patrol-history-controls">
        <button class="patrol-history-start" id="patrolStart" type="button">▶ INICIAR PATRULHAMENTO</button>
        <button class="patrol-history-stop" id="patrolStop" type="button" disabled>■ FINALIZAR PATRULHAMENTO</button>
      </div>
      <div class="patrol-history-feedback" id="patrolFeedback" role="status" aria-live="polite">Rastreamento desligado. Nenhuma coordenada está sendo coletada.</div>
      <div class="patrol-history-stats">
        <article><small>Início do turno</small><strong id="patrolStartedAt">—</strong></article>
        <article><small>Pontos registrados</small><strong id="patrolPointCount">0</strong></article>
        <article><small>Distância registrada</small><strong id="patrolDistance">0 m</strong></article>
      </div>
      <div class="patrol-history-map" id="patrolHistoryMap"><div class="patrol-history-map-placeholder">O mapa aparecerá quando houver coordenadas registradas.</div><button class="patrol-history-map-follow" id="patrolHistoryMapFollow" type="button" aria-label="Retomar acompanhamento do GPS">◎ Seguir GPS</button></div>
      <section class="patrol-history-timeline"><div class="patrol-history-section-title"><h3>Histórico por dia</h3><button id="patrolRefresh" type="button">Atualizar</button></div><div class="patrol-history-day-actions"><button id="patrolCopySelected" type="button">Copiar dias selecionados</button><button id="patrolDeleteSelected" type="button" class="danger" disabled>Excluir selecionados</button></div><p class="patrol-history-help">Selecione os dias que deseja copiar ou excluir. O resumo apresenta horários, vias principais e bairros identificados.</p><div id="patrolTimeline"><p class="patrol-history-empty">Carregando histórico…</p></div></section>
    </section>`;
  const $=selector=>root.querySelector(selector);
  const startButton=$('#patrolStart'),stopButton=$('#patrolStop'),feedback=$('#patrolFeedback');
  const statusNode=$('#patrolShiftStatus'),startedNode=$('#patrolStartedAt'),countNode=$('#patrolPointCount'),distanceNode=$('#patrolDistance');
  const setFeedback=(message,type='info')=>{feedback.textContent=message;feedback.dataset.type=type};
  const setBusy=value=>{busy=value;startButton.disabled=value||Boolean(activeShift);stopButton.disabled=value||!activeShift;};
  function updateControls(){
    const active=Boolean(activeShift);
    statusNode.textContent=active?'EM PATRULHAMENTO':'ENCERRADO';
    statusNode.dataset.active=String(active);
    startedNode.textContent=active?localTime(activeShift.startedAt):'—';
    startButton.disabled=busy||active;
    stopButton.disabled=busy||!active;
    startButton.hidden=active;
    stopButton.hidden=!active;
  }
  async function reverseGeocode(point) {
    const now=Date.now();
    if (lastGeocodePromise) return lastGeocodePromise;
    if (now-lastGeocodeAt<12000 && lastGeocodePoint && metersBetween(lastGeocodePoint,point)<45) return lastAddress;
    lastGeocodeAt=now;lastGeocodePoint=point;
    lastGeocodePromise=(async()=>{
      try {
        const url='https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat='+encodeURIComponent(point.lat)+'&lon='+encodeURIComponent(point.lng);
        const response=await fetch(url,{headers:{Accept:'application/json'}});
        if(!response.ok)throw new Error('Consulta de endereço indisponível');
        lastAddress=normalizeAddress(await response.json());
      } catch { /* A coordenada permanece válida mesmo sem endereço. */ }
      finally { lastGeocodePromise=null; }
      return lastAddress;
    })();
    return lastGeocodePromise;
  }
  async function savePoint(point,{force=false}={}) {
    if (!activeShift || !point || disposed || saveInProgress) return false;
    const recordedAt=new Date(Number(point.timestamp)||Date.now()).toISOString();
    if (Number(point.accuracy)>MAX_ACCEPTED_ACCURACY_METERS) return false;
    if (lastSavedPoint && !force) {
      const elapsed=Number(point.timestamp)-lastSavedAt;
      if (elapsed<MIN_RECORD_INTERVAL_MS && metersBetween(lastSavedPoint,point)<MIN_RECORD_DISTANCE_METERS) return false;
    }
    saveInProgress=true;
    try {
      let address=lastAddress;
      if (!lastGeocodePoint || metersBetween(lastGeocodePoint,point)>=45 || Date.now()-lastGeocodeAt>=60000) address=await reverseGeocode(point);
      const payload={
        session_id:activeShift.id, latitude:point.lat, longitude:point.lng,
        accuracy_m:Math.round(Number(point.accuracy)||0), recorded_at:recordedAt,
        street:address.street||null, neighborhood:address.neighborhood||null
      };
      const {error}=await client.from('patrol_points').upsert(payload,{onConflict:'session_id,recorded_at',ignoreDuplicates:true});
      if(error){setFeedback('Ponto ainda não sincronizado: '+(error.message||'erro de conexão')+'. O próximo ponto será tentado novamente.','error');return false;}
      const previousPoint=lastSavedPoint;
      if(previousPoint)totalDistanceMeters+=metersBetween(previousPoint,point);
      lastSavedPoint=point;lastSavedAt=Number(point.timestamp)||Date.now();
      livePoints.push({latitude:point.lat,longitude:point.lng,recorded_at:recordedAt});
      countNode.textContent=String(Number(countNode.textContent||0)+1);
      void showSessionOnMap(livePoints,{followDevice:true,devicePosition:point});
      setFeedback('GPS ativo • '+(address.street||'via não identificada')+' • '+(address.neighborhood||'bairro não identificado'),'success');
      updateStatsFromLast();
      return true;
    } finally { saveInProgress=false; }
  }
  function updateStatsFromLast() {
    distanceNode.dataset.meters=String(totalDistanceMeters);
    distanceNode.textContent=totalDistanceMeters>=1000?(totalDistanceMeters/1000).toFixed(2).replace('.',',')+' km':Math.round(totalDistanceMeters)+' m';
  }
  function onLocation(snapshot) {
    positionStatus=snapshot.status;
    if(!activeShift)return;
    if(snapshot.status==='active'&&snapshot.position){lastDevicePosition=snapshot.position;if(activeShift){void savePoint(snapshot.position);if(livePoints.length)void showSessionOnMap(livePoints,{followDevice:true,devicePosition:snapshot.position});}}
    else if(snapshot.status==='lost')setFeedback('Sem sinal GPS. O registro será retomado quando a localização voltar.','warning');
    else if(snapshot.status==='denied')setFeedback('Permissão de localização negada. Autorize o GPS para registrar o turno.','error');
  }
  async function flushNativeQueue() {
    if(!activeShift||flushInProgress)return;
    if(Date.now()-Date.parse(activeShift.startedAt)>=MAX_SHIFT_DURATION_MS){setFeedback('Limite máximo de 12 horas atingido. Finalizando o turno automaticamente.','warning');await stopShift();return;}
    if(!Capacitor.isNativePlatform())return;
    flushInProgress=true;
    const plugin=registerPlugin('PatrolBackground');
    try {
      const result=await plugin.getPendingLocations();
      const locations=Array.isArray(result?.locations)?result.locations:[];
      if(!locations.length)return;
      const rawPoints=locations.filter(p=>Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng))&&Number(p.timestamp)>=Date.parse(activeShift.startedAt));
      const points=[];let sampledPoint=null;
      for(const raw of rawPoints){const candidate={lat:Number(raw.lat),lng:Number(raw.lng),accuracy:Number(raw.accuracy)||0,timestamp:Number(raw.timestamp)};if(candidate.accuracy>MAX_ACCEPTED_ACCURACY_METERS)continue;if(!sampledPoint||candidate.timestamp-sampledPoint.timestamp>=MIN_RECORD_INTERVAL_MS||metersBetween(sampledPoint,candidate)>=MIN_RECORD_DISTANCE_METERS){points.push(raw);sampledPoint=candidate;}}
      const geocoded=[];let lastQueuePoint=null;
      for(const p of points){
        const point={lat:Number(p.lat),lng:Number(p.lng),accuracy:Number(p.accuracy)||0,timestamp:Number(p.timestamp)};
        let address=lastAddress;
        if(!lastQueuePoint||metersBetween(lastQueuePoint,point)>=45){const wait=Math.max(0,1100-(Date.now()-lastQueueGeocodeAt));if(wait)await new Promise(resolve=>setTimeout(resolve,wait));address=await reverseGeocode(point);lastQueueGeocodeAt=Date.now();lastQueuePoint=point;}
        geocoded.push({session_id:activeShift.id,latitude:point.lat,longitude:point.lng,accuracy_m:Math.round(point.accuracy),recorded_at:new Date(point.timestamp).toISOString(),street:address.street||null,neighborhood:address.neighborhood||null});
      }
      for(let i=0;i<geocoded.length;i+=100){const batch=geocoded.slice(i,i+100);if(batch.length){const {error}=await client.from('patrol_points').upsert(batch,{onConflict:'session_id,recorded_at',ignoreDuplicates:true});if(error)throw error;}}
      const maxTimestamp=locations.reduce((max,p)=>Math.max(max,Number(p.timestamp)||0),0);
      await plugin.clearPendingLocations({throughTimestamp:maxTimestamp});
      if(points.length){countNode.textContent=String(Number(countNode.textContent||0)+points.length);setFeedback(points.length+' coordenadas do período em segundo plano sincronizadas.','success');const {data:allPoints}=await client.from('patrol_points').select('id,latitude,longitude,recorded_at').eq('session_id',activeShift.id).order('recorded_at',{ascending:true}).limit(5000);livePoints=allPoints||[];if(livePoints.length){lastSavedPoint={lat:Number(livePoints.at(-1).latitude),lng:Number(livePoints.at(-1).longitude),timestamp:Date.parse(livePoints.at(-1).recorded_at)};lastSavedAt=lastSavedPoint.timestamp;totalDistanceMeters=0;for(let i=1;i<livePoints.length;i++)totalDistanceMeters+=metersBetween({lat:Number(livePoints[i-1].latitude),lng:Number(livePoints[i-1].longitude)},{lat:Number(livePoints[i].latitude),lng:Number(livePoints[i].longitude)});updateStatsFromLast();void showSessionOnMap(livePoints,{followDevice:true,devicePosition:lastDevicePosition});}}
    } catch(error) { setFeedback('Há coordenadas aguardando sincronização. '+(error.message||''),'warning'); }
    finally { flushInProgress=false; }
  }
  async function startShift() {
    if(busy||activeShift)return;
    if(!client||!userId||!cityId){onError('Não foi possível validar usuário e cidade para iniciar o turno.');return;}
    setBusy(true);setFeedback('Solicitando permissão e iniciando o GPS…');
    try {
      const {data,error}=await client.from('patrol_sessions').insert({city_id:cityId}).select('id,started_at').single();
      if(error)throw error;
      activeShift={id:data.id,userId,cityId,startedAt:data.started_at||new Date().toISOString()};
      saveActiveShift(activeShift);lastSavedPoint=null;lastSavedAt=0;lastHourlyBucket=null;totalDistanceMeters=0;livePoints=[];lastAddress={street:'',neighborhood:''};
      const trackingStarted=await startPatrolLocation();
      if(trackingStarted===false)throw new Error('O GPS não foi iniciado. Verifique as permissões e a localização do aparelho.');
      if(Capacitor.isNativePlatform())await registerPlugin('PatrolBackground').setRecording({enabled:true});
      unsubscribe=subscribePatrolLocation(onLocation);
      flushTimer=setInterval(()=>void flushNativeQueue(),15000);
      if(Capacitor.isNativePlatform())await flushNativeQueue();
      updateControls();setFeedback('Patrulhamento iniciado. O registro está limitado a este turno.','success');
    } catch(error) {
      if(activeShift?.id){await client.from('patrol_sessions').update({status:'interrupted',ended_at:new Date().toISOString()}).eq('id',activeShift.id).then(()=>{}).catch(()=>{});}
      if(Capacitor.isNativePlatform())await registerPlugin('PatrolBackground').setRecording({enabled:false}).catch(()=>{});
      activeShift=null;saveActiveShift(null);
      setFeedback('Não foi possível iniciar o patrulhamento: '+(error.message||'erro desconhecido'),'error');
      onError(error.message||'Falha ao iniciar patrulhamento.');
    } finally {setBusy(false);updateControls();}
  }
  async function stopShift() {
    if(busy||!activeShift)return;
    setBusy(true);setFeedback('Finalizando turno e sincronizando as últimas coordenadas…');
    const shift=activeShift;
    try {
      // O GPS permanece ativo após o encerramento; apenas a gravação do turno é interrompida.
      await flushNativeQueue();
      const {error}=await client.from('patrol_sessions').update({status:'completed',ended_at:new Date().toISOString()}).eq('id',shift.id);
      if(error)throw error;
      if(Capacitor.isNativePlatform())await registerPlugin('PatrolBackground').setRecording({enabled:false});
      activeShift=null;saveActiveShift(null);
      if(flushTimer)clearInterval(flushTimer);flushTimer=null;
      unsubscribe();unsubscribe=()=>{};
      updateControls();setFeedback('Patrulhamento finalizado. O registro do turno foi encerrado; o GPS continua ativo para a aba Mapa.','success');
      await loadHistory();
    } catch(error) {
      setFeedback('Não foi possível confirmar o encerramento no banco de dados. Mantenha o aplicativo aberto e tente novamente. '+(error.message||''),'error');
      onError(error.message||'Falha ao finalizar turno.');
    } finally {setBusy(false);updateControls();}
  }
  function formatDay(date){return new Date(date).toLocaleDateString('pt-BR');}
  function dayKey(date){const d=new Date(date);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function summarizeDay(day,sessions){
    const all=sessions.flatMap(s=>s.points||[]).sort((a,b)=>new Date(a.recorded_at)-new Date(b.recorded_at));
    const hourly=new Map();
    for(const point of all){const d=new Date(point.recorded_at);const key=String(d.getHours()).padStart(2,'0')+':00';if(!hourly.has(key))hourly.set(key,point);}
    const roads=[...new Set(all.map(p=>p.street).filter(Boolean))];
    const neighborhoods=[...new Set(all.map(p=>p.neighborhood).filter(Boolean))];
    const first=all[0]?.recorded_at||sessions[0]?.started_at;
    const last=all.at(-1)?.recorded_at||sessions.at(-1)?.ended_at||sessions.at(-1)?.started_at;
    return {all,hourly:[...hourly.entries()],roads,neighborhoods,first,last};
  }
  function dayText(day,sessions){
    const s=summarizeDay(day,sessions);
    const lines=['HISTÓRICO DE PATRULHAMENTO — '+formatDay(day),'Período: '+localTime(s.first)+' até '+localTime(s.last),
      'Turnos: '+sessions.length,'Pontos registrados: '+s.all.length,
      'Pontos de referência por hora: '+(s.hourly.map(([hour,p])=>hour+' — '+(p.street||'via não identificada')+' — '+(p.neighborhood||'bairro não identificado')).join('; ')||'não disponíveis'),
      'Vias identificadas: '+(s.roads.join('; ')||'não identificadas'),
      'Bairros identificados: '+(s.neighborhoods.join('; ')||'não identificados')];
    return lines.join('\n');
  }
  function selectedDayCards(){return [...root.querySelectorAll('[data-patrol-day]:checked')].map(input=>input.value);}
  function updateDayActions(){const selected=selectedDayCards();$('#patrolDeleteSelected').disabled=!selected.length;$('#patrolCopySelected').disabled=!selected.length;}
  async function loadHistory() {
    const host=$('#patrolTimeline');
    const retentionCutoff=new Date(Date.now()-HISTORY_RETENTION_MS).toISOString();
    const {error:retentionError}=await client.from('patrol_sessions').delete().eq('user_id',userId).eq('city_id',cityId).neq('status','active').lt('started_at',retentionCutoff);
    if(retentionError)console.warn('Não foi possível aplicar a retenção de 24 horas do histórico.',retentionError);
    host.innerHTML='<p class="patrol-history-empty">Carregando histórico…</p>';
    const {data:sessions,error}=await client.from('patrol_sessions').select('id,started_at,ended_at,status').eq('user_id',userId).eq('city_id',cityId).order('started_at',{ascending:false}).limit(120);
    if(error){host.textContent='Não foi possível consultar o histórico: '+error.message;return;}
    sessionsForDeletion=(sessions||[]).map(session=>session.id);
    if(!sessions?.length){host.innerHTML='<p class="patrol-history-empty">Nenhum turno registrado nesta cidade.</p>';return;}
    const grouped=new Map();
    for(const session of sessions){
      const {data:points,error:pointsError}=await client.from('patrol_points').select('id,latitude,longitude,accuracy_m,recorded_at,street,neighborhood').eq('session_id',session.id).order('recorded_at',{ascending:true}).limit(5000);
      if(pointsError){setFeedback('Não foi possível carregar todos os pontos: '+pointsError.message,'warning');}
      const key=dayKey(session.started_at);
      if(!grouped.has(key))grouped.set(key,[]);
      grouped.get(key).push({...session,points:points||[]});
    }
    host.innerHTML='';
    for(const [day,daySessions] of grouped){
      const summary=summarizeDay(day,daySessions);
      const card=document.createElement('article');card.className='patrol-history-day';
      const head=document.createElement('div');head.className='patrol-history-day-head';
      const label=document.createElement('label');label.className='patrol-history-day-select';
      const check=document.createElement('input');check.type='checkbox';check.dataset.patrolDay='';check.value=day;check.disabled=daySessions.some(s=>s.status==='active');check.title=check.disabled?'Finalize o turno antes de excluir este dia.':'';check.addEventListener('change',updateDayActions);
      const title=document.createElement('strong');title.textContent=formatDay(daySessions[0].started_at);
      label.append(check,title);
      const copy=document.createElement('button');copy.type='button';copy.textContent='Copiar dia';copy.addEventListener('click',()=>copyText(dayText(day,daySessions)));
      head.append(label,copy);
      const meta=document.createElement('p');meta.textContent=daySessions.length+' turno(s) • '+summary.all.length+' pontos • '+(summary.roads.length?'vias: '+summary.roads.join(', '):'vias não identificadas');
      const neighborhoods=document.createElement('p');neighborhoods.textContent='Bairros: '+(summary.neighborhoods.join(', ')||'não identificados');
      const hourly=document.createElement('ol');hourly.className='patrol-history-hourly';
      for(const [hour,point] of summary.hourly){const li=document.createElement('li');li.textContent=hour+' — '+(point.street||'Via não identificada')+' • '+(point.neighborhood||'Bairro não identificado');hourly.append(li);}
      const details=document.createElement('details');const summaryNode=document.createElement('summary');summaryNode.textContent='Detalhes dos turnos e pontos';details.append(summaryNode);
      for(const session of daySessions){
        const section=document.createElement('section');section.className='patrol-history-day-session';
        const sessionInfo=document.createElement('p');sessionInfo.textContent=localTime(session.started_at)+' até '+(session.ended_at?localTime(session.ended_at):'em andamento')+' • '+session.points.length+' pontos';
        const view=document.createElement('button');view.type='button';view.textContent='Ver trajeto';view.addEventListener('click',()=>showSessionOnMap(session.points,{followDevice:false}));const exportGpx=document.createElement('button');exportGpx.type='button';exportGpx.textContent='Exportar GPX';exportGpx.addEventListener('click',()=>downloadSessionGpx(session));
        const list=document.createElement('ol');list.className='patrol-history-points';
        for(const point of session.points){const item=document.createElement('li');const time=document.createElement('time');time.textContent=new Date(point.recorded_at).toLocaleTimeString('pt-BR');const via=document.createElement('span');via.textContent=[point.street||'Via não identificada',point.neighborhood||'Bairro não identificado'].join(' • ');item.append(time,via);list.append(item);}
        section.append(sessionInfo,view,exportGpx,list);details.append(section);
      }
      card.append(head,meta,neighborhoods,hourly,details);host.append(card);
    }
    updateDayActions();
    if(activeShift){const {data}=await client.from('patrol_points').select('id,latitude,longitude,recorded_at').eq('session_id',activeShift.id).order('recorded_at',{ascending:true}).limit(5000);countNode.textContent=String(data?.length||0);livePoints=data||[];lastSavedPoint=livePoints.length?{lat:Number(livePoints.at(-1).latitude),lng:Number(livePoints.at(-1).longitude),timestamp:Date.parse(livePoints.at(-1).recorded_at)}:null;lastSavedAt=lastSavedPoint?.timestamp||0;totalDistanceMeters=0;for(let i=1;i<livePoints.length;i++)totalDistanceMeters+=metersBetween({lat:Number(livePoints[i-1].latitude),lng:Number(livePoints[i-1].longitude)},{lat:Number(livePoints[i].latitude),lng:Number(livePoints[i].longitude)});updateStatsFromLast();if(livePoints.length)showSessionOnMap(livePoints,{followDevice:true,devicePosition:lastDevicePosition});}
  }
  function downloadSessionGpx(session){
    const points=(session.points||[]).filter(p=>Number.isFinite(Number(p.latitude))&&Number.isFinite(Number(p.longitude)));
    if(!points.length){setFeedback('Este turno não possui coordenadas para exportar.','warning');return;}
    const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&apos;');
    const trackPoints=points.map(p=>`<trkpt lat="${Number(p.latitude)}" lon="${Number(p.longitude)}"><time>${new Date(p.recorded_at).toISOString()}</time><extensions><accuracy>${Number(p.accuracy_m)||0}</accuracy><street>${esc(p.street)}</street><neighborhood>${esc(p.neighborhood)}</neighborhood></extensions></trkpt>`).join('');
    const gpx=`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Cadastro Criminal - Histórico de Patrulhamento" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Patrulhamento ${new Date(session.started_at).toLocaleDateString('pt-BR')}</name><trkseg>${trackPoints}</trkseg></trk></gpx>`;
    const url=URL.createObjectURL(new Blob([gpx],{type:'application/gpx+xml;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='patrulhamento-'+new Date(session.started_at).toISOString().slice(0,10)+'.gpx';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);setFeedback('Arquivo GPX do trajeto preparado.','success');
  }
  async function copyText(value){
    try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);else{const area=document.createElement('textarea');area.value=value;root.append(area);area.select();document.execCommand('copy');area.remove();}setFeedback('Histórico copiado para a área de transferência.','success');}
    catch(error){setFeedback('Não foi possível copiar o histórico. '+(error.message||''),'error');}
  }
  $('#patrolCopySelected').addEventListener('click',async()=>{
    const selected=new Set(selectedDayCards());const groups=[];
    const {data:sessions,error}=await client.from('patrol_sessions').select('id,started_at,ended_at,status').eq('user_id',userId).eq('city_id',cityId).order('started_at',{ascending:true}).limit(120);
    if(error){setFeedback('Falha ao preparar cópia: '+error.message,'error');return;}
    for(const session of sessions||[]){if(!selected.has(dayKey(session.started_at)))continue;const {data:points}=await client.from('patrol_points').select('latitude,longitude,recorded_at,street,neighborhood').eq('session_id',session.id).order('recorded_at',{ascending:true}).limit(5000);const key=dayKey(session.started_at);if(!groups.some(g=>g.day===key))groups.push({day:key,sessions:[]});groups.find(g=>g.day===key).sessions.push({...session,points:points||[]});}
    await copyText(groups.map(g=>dayText(g.day,g.sessions)).join('\n\n--------------------\n\n'));
  });
  $('#patrolDeleteSelected').addEventListener('click',async()=>{
    const selected=selectedDayCards();if(!selected.length)return;
    if(!window.confirm('Excluir definitivamente todo o histórico dos dias selecionados? Esta ação não pode ser desfeita.'))return;
    const ids=sessionsForDeletion;
    const {data:sessions,error}=await client.from('patrol_sessions').select('id,started_at').eq('user_id',userId).eq('city_id',cityId).in('id',ids||[]).limit(500);
    if(error){setFeedback('Não foi possível identificar os turnos: '+error.message,'error');return;}
    const targets=(sessions||[]).filter(s=>selected.includes(dayKey(s.started_at))).map(s=>s.id);
    if(!targets.length)return;
    const {error:deleteError}=await client.from('patrol_sessions').delete().in('id',targets);
    if(deleteError){setFeedback('Não foi possível excluir. Verifique a política de acesso do banco: '+deleteError.message,'error');return;}
    setFeedback('Histórico dos dias selecionados excluído.','success');await loadHistory();
  });
  async function showSessionOnMap(points,{followDevice=false,devicePosition=lastDevicePosition}={}) {
    if(!points.length&&!devicePosition)return;
    try {
      const L=await loadLeaflet();if(disposed)return;
      const mapHost=$('#patrolHistoryMap');
      if(!map){mapHost.querySelector('.patrol-history-map-placeholder')?.remove();map=L.map(mapHost).setView(devicePosition?[devicePosition.lat,devicePosition.lng]:[points[0].latitude,points[0].longitude],17);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);map.on('dragstart',()=>{if(followLiveMap){followLiveMap=false;updateHistoryFollowControl();}});}
      const latlngs=points.map(p=>[Number(p.latitude),Number(p.longitude)]);
      if(latlngs.length){if(routeLine)routeLine.remove();routeLine=L.polyline(latlngs,{color:'#27845c',weight:5,opacity:.85}).addTo(map);}
      if(devicePosition&&Number.isFinite(Number(devicePosition.lat))&&Number.isFinite(Number(devicePosition.lng))){lastDevicePosition=devicePosition;const position=[Number(devicePosition.lat),Number(devicePosition.lng)];if(!deviceMarker)deviceMarker=L.circleMarker(position,{radius:9,color:'#fff',weight:3,fillColor:'#2478db',fillOpacity:1}).addTo(map).bindTooltip('Dispositivo');else deviceMarker.setLatLng(position);if(followDevice&&followLiveMap){if(map.getZoom()<16)map.setZoom(16);map.panTo(position,{animate:true,duration:.35});}}
      else if(!followDevice&&latlngs.length)map.fitBounds(routeLine.getBounds(),{padding:[24,24]});
      updateHistoryFollowControl();setTimeout(()=>map?.invalidateSize(),100);
    } catch(error){setFeedback(error.message||'Não foi possível abrir o mapa.','error');}
  }
  function updateHistoryFollowControl(){const button=$('#patrolHistoryMapFollow');if(!button)return;button.textContent=followLiveMap?'◎ GPS seguindo':'◎ Seguir GPS';button.dataset.follow=String(followLiveMap);}
  $('#patrolHistoryMapFollow').addEventListener('click',()=>{followLiveMap=true;updateHistoryFollowControl();if(lastDevicePosition)void showSessionOnMap(livePoints,{followDevice:true,devicePosition:lastDevicePosition});});
  startButton.addEventListener('click',()=>void startShift());
  stopButton.addEventListener('click',()=>void stopShift());
  $('#patrolRefresh').addEventListener('click',()=>void loadHistory());
  unsubscribe=subscribePatrolLocation(onLocation);
  updateControls();
  if(activeShift&&Date.now()-Date.parse(activeShift.startedAt)>=MAX_SHIFT_DURATION_MS)void stopShift();
  if(activeShift){
    void startPatrolLocation();
    if(Capacitor.isNativePlatform())void registerPlugin('PatrolBackground').setRecording({enabled:true});
    flushTimer=setInterval(()=>void flushNativeQueue(),15000);
    void flushNativeQueue();
    setFeedback('Turno em andamento. O registro continua ativo até você finalizar.','success');
  }
  void loadHistory();
  return ()=>{disposed=true;unsubscribe();if(flushTimer)clearInterval(flushTimer);};
}
