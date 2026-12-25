import { Capacitor, registerPlugin } from '@capacitor/core';
import { startPatrolLocation, stopPatrolLocation, subscribePatrolLocation } from './patrol-location.js';
import './patrol-history.css';

const ACTIVE_KEY = 'cadastro-patrol-active-v1';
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
  let map=null,routeLine=null,disposed=false,lastSavedPoint=null,lastAddress={street:'',neighborhood:''},livePoints=[];
  let lastGeocodeAt=0,lastGeocodePoint=null,lastGeocodePromise=null,lastSavedAt=0;
  // Estado do turno: distância acumulada e geocodificação da fila nativa.
  let totalDistanceMeters=0,lastQueueGeocodeAt=0;
  let unsubscribe=()=>{},flushTimer=null,positionStatus='stopped',busy=false;
  root.innerHTML=`
    <section class="patrol-history-page">
      <header class="patrol-history-header">
        <div><p class="patrol-history-eyebrow">REGISTRO INDIVIDUAL POR TURNO</p><h2>Histórico de patrulhamento</h2><p class="patrol-history-subtitle">O GPS só registra deslocamentos após o início manual do turno.</p></div>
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
      <div class="patrol-history-map" id="patrolHistoryMap"><div class="patrol-history-map-placeholder">O mapa aparecerá quando houver coordenadas registradas.</div></div>
      <section class="patrol-history-timeline"><div class="patrol-history-section-title"><h3>Linha do tempo</h3><button id="patrolRefresh" type="button">Atualizar</button></div><div id="patrolTimeline"><p class="patrol-history-empty">Carregando histórico…</p></div></section>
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
    if (!activeShift || !point || disposed) return false;
    const recordedAt=new Date(Number(point.timestamp)||Date.now()).toISOString();
    if (Number(point.accuracy)>100) return false;
    if (lastSavedPoint && !force) {
      const elapsed=Number(point.timestamp)-lastSavedAt;
      if (metersBetween(lastSavedPoint,point)<18 && elapsed<30000) return false;
    }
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
    void showSessionOnMap(livePoints);
    setFeedback('GPS ativo • '+(address.street||'via não identificada')+' • '+(address.neighborhood||'bairro não identificado'),'success');
    updateStatsFromLast();
    return true;
  }
  function updateStatsFromLast() {
    distanceNode.dataset.meters=String(totalDistanceMeters);
    distanceNode.textContent=totalDistanceMeters>=1000?(totalDistanceMeters/1000).toFixed(2).replace('.',',')+' km':Math.round(totalDistanceMeters)+' m';
  }
  function onLocation(snapshot) {
    positionStatus=snapshot.status;
    if(!activeShift)return;
    if(snapshot.status==='active'&&snapshot.position) void savePoint(snapshot.position);
    else if(snapshot.status==='lost')setFeedback('Sem sinal GPS. O registro será retomado quando a localização voltar.','warning');
    else if(snapshot.status==='denied')setFeedback('Permissão de localização negada. Autorize o GPS para registrar o turno.','error');
  }
  async function flushNativeQueue() {
    if(!activeShift||!Capacitor.isNativePlatform())return;
    const plugin=registerPlugin('PatrolBackground');
    try {
      const result=await plugin.getPendingLocations();
      const locations=Array.isArray(result?.locations)?result.locations:[];
      if(!locations.length)return;
      const points=locations.filter(p=>Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng))&&Number(p.timestamp)>=Date.parse(activeShift.startedAt));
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
      if(points.length){countNode.textContent=String(Number(countNode.textContent||0)+points.length);setFeedback(points.length+' coordenadas do período em segundo plano sincronizadas.','success');const {data:allPoints}=await client.from('patrol_points').select('id,latitude,longitude,recorded_at').eq('session_id',activeShift.id).order('recorded_at',{ascending:true}).limit(5000);livePoints=allPoints||[];if(livePoints.length)void showSessionOnMap(livePoints);}
    } catch(error) { setFeedback('Há coordenadas aguardando sincronização. '+(error.message||''),'warning'); }
  }
  async function startShift() {
    if(busy||activeShift)return;
    if(!client||!userId||!cityId){onError('Não foi possível validar usuário e cidade para iniciar o turno.');return;}
    setBusy(true);setFeedback('Solicitando permissão e iniciando o GPS…');
    try {
      const {data,error}=await client.from('patrol_sessions').insert({city_id:cityId}).select('id,started_at').single();
      if(error)throw error;
      activeShift={id:data.id,userId,cityId,startedAt:data.started_at||new Date().toISOString()};
      saveActiveShift(activeShift);lastSavedPoint=null;lastSavedAt=0;totalDistanceMeters=0;livePoints=[];lastAddress={street:'',neighborhood:''};
      const trackingStarted=await startPatrolLocation();
      if(trackingStarted===false)throw new Error('O GPS não foi iniciado. Verifique as permissões e a localização do aparelho.');
      unsubscribe=subscribePatrolLocation(onLocation);
      flushTimer=setInterval(()=>void flushNativeQueue(),15000);
      if(Capacitor.isNativePlatform())await flushNativeQueue();
      updateControls();setFeedback('Patrulhamento iniciado. O registro está limitado a este turno.','success');
    } catch(error) {
      if(activeShift?.id){await client.from('patrol_sessions').update({status:'interrupted',ended_at:new Date().toISOString()}).eq('id',activeShift.id).then(()=>{}).catch(()=>{});}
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
  async function loadHistory() {
    const host=$('#patrolTimeline');
    host.innerHTML='<p class="patrol-history-empty">Carregando histórico…</p>';
    const {data: sessions,error}=await client.from('patrol_sessions').select('id,started_at,ended_at,status').eq('user_id',userId).eq('city_id',cityId).order('started_at',{ascending:false}).limit(30);
    if(error){host.textContent='Não foi possível consultar o histórico: '+error.message;return;}
    if(!sessions?.length){host.innerHTML='<p class="patrol-history-empty">Nenhum turno registrado nesta cidade.</p>';return;}
    host.innerHTML='';
    for(const session of sessions){
      const {data:points}=await client.from('patrol_points').select('id,latitude,longitude,accuracy_m,recorded_at,street,neighborhood').eq('session_id',session.id).order('recorded_at',{ascending:true}).limit(5000);
      const card=document.createElement('article');card.className='patrol-history-session';
      const title=document.createElement('strong');title.textContent=new Date(session.started_at).toLocaleDateString('pt-BR',{dateStyle:'full'});
      const summary=document.createElement('span');summary.textContent=localTime(session.started_at)+' até '+(session.ended_at?localTime(session.ended_at):'em andamento')+' • '+(points?.length||0)+' pontos';
      const list=document.createElement('ol');list.className='patrol-history-points';
      for(const point of points||[]){
        const item=document.createElement('li');
        const time=document.createElement('time');time.textContent=new Date(point.recorded_at).toLocaleTimeString('pt-BR');
        const via=document.createElement('span');via.textContent=[point.street||'Via não identificada',point.neighborhood||'Bairro não identificado'].join(' • ');
        item.append(time,via);list.append(item);
      }
      const toggle=document.createElement('button');toggle.type='button';toggle.textContent='Ver trajeto';toggle.addEventListener('click',()=>showSessionOnMap(points||[]));
      card.append(title,summary,toggle,list);host.append(card);
    }
    const active=activeShift;
    if(active){const {data}=await client.from('patrol_points').select('id,latitude,longitude,recorded_at').eq('session_id',active.id).order('recorded_at',{ascending:true}).limit(5000);countNode.textContent=String(data?.length||0);livePoints=data||[];if(livePoints.length)showSessionOnMap(livePoints);}
  }
  async function showSessionOnMap(points) {
    if(!points.length)return;
    try {
      const L=await loadLeaflet();if(disposed)return;
      if(!map){$('#patrolHistoryMap').innerHTML='';map=L.map($('#patrolHistoryMap')).setView([points[0].latitude,points[0].longitude],15);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);}
      const latlngs=points.map(p=>[Number(p.latitude),Number(p.longitude)]);
      if(routeLine)routeLine.remove();
      routeLine=L.polyline(latlngs,{color:'#27845c',weight:5,opacity:.85}).addTo(map);
      map.fitBounds(routeLine.getBounds(),{padding:[24,24]});
      setTimeout(()=>map?.invalidateSize(),100);
    } catch(error){setFeedback(error.message||'Não foi possível abrir o mapa.','error');}
  }
  startButton.addEventListener('click',()=>void startShift());
  stopButton.addEventListener('click',()=>void stopShift());
  $('#patrolRefresh').addEventListener('click',()=>void loadHistory());
  unsubscribe=subscribePatrolLocation(onLocation);
  updateControls();
  if(activeShift){
    void startPatrolLocation();
    flushTimer=setInterval(()=>void flushNativeQueue(),15000);
    void flushNativeQueue();
    setFeedback('Turno em andamento. O registro continua ativo até você finalizar.','success');
  }
  void loadHistory();
  return ()=>{disposed=true;unsubscribe();if(flushTimer)clearInterval(flushTimer);};
}
