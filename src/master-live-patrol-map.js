import './master-live-patrol-map.css';

const LEAFLET_CSS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const ROTATE_JS='https://unpkg.com/@tomickigrzegorz/leaflet-rotate@0.3.0/dist/leaflet-rotate.umd.min.js';
let leafletPromise,rotatePromise;
function loadScript(src,selector){
  return new Promise((resolve,reject)=>{
    let script=document.querySelector(selector)||document.querySelector('script[src="'+src+'"]');
    if(script?.dataset.loaded==='true'){resolve();return}
    if(!script){
      script=document.createElement('script');script.src=src;script.async=true;
      if(selector==='[data-patrol-leaflet-js]')script.dataset.patrolLeafletJs='';
      if(selector==='[data-patrol-rotate-js]')script.dataset.patrolRotateJs='';
      document.head.append(script);
    }
    const loaded=()=>{script.dataset.loaded='true';resolve()};
    const failed=()=>reject(new Error('Não foi possível carregar um componente do mapa.'));
    script.addEventListener('load',loaded,{once:true});
    script.addEventListener('error',failed,{once:true});
  });
}
function loadLeaflet(){
  if(window.L?.Map)return Promise.resolve(window.L);
  if(leafletPromise)return leafletPromise;
  leafletPromise=new Promise(async(resolve,reject)=>{
    try{
      if(!document.querySelector('[data-patrol-leaflet-css]')){
        const link=document.createElement('link');link.rel='stylesheet';link.href=LEAFLET_CSS;link.dataset.patrolLeafletCss='';document.head.append(link);
      }
      await loadScript(LEAFLET_JS,'[data-patrol-leaflet-js]');
      if(!window.L?.Map)throw new Error('A biblioteca do mapa não foi carregada.');
      resolve(window.L);
    }catch(error){leafletPromise=null;reject(error)}
  });
  return leafletPromise;
}
function loadMapRotation(){
  if(window.L?.Map?.prototype?.setBearing)return Promise.resolve(true);
  if(rotatePromise)return rotatePromise;
  rotatePromise=loadScript(ROTATE_JS,'[data-patrol-rotate-js]')
    .then(()=>Boolean(window.L?.Map?.prototype?.setBearing))
    .catch(()=>false);
  return rotatePromise;
}
function distanceMeters(a,b){
  const rad=v=>v*Math.PI/180,dLat=rad(b.lat-a.lat),dLon=rad(b.lng-a.lng);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
function destinationPoint(point,bearing,distance=32){
  const radius=6371000,angle=distance/radius,brng=bearing*Math.PI/180,lat1=point.lat*Math.PI/180,lon1=point.lng*Math.PI/180;
  const lat2=Math.asin(Math.sin(lat1)*Math.cos(angle)+Math.cos(lat1)*Math.sin(angle)*Math.cos(brng));
  const lon2=lon1+Math.atan2(Math.sin(brng)*Math.sin(angle)*Math.cos(lat1),Math.cos(angle)-Math.sin(lat1)*Math.sin(lat2));
  return [lat2*180/Math.PI,((lon2*180/Math.PI+540)%360)-180];
}
function streetFromAddress(address){
  if(!address)return '';
  const a=address.address||{};
  return a.road||a.pedestrian||a.residential||a.footway||a.path||a.neighbourhood||a.suburb||a.city_district||'';
}
function normalizeHeading(value){
  if(!Number.isFinite(value))return null;
  return (value%360+360)%360;
}
export function mountMasterLivePatrolMap(root,{onError=()=>{}}={}){
  let map=null,marker=null,accuracyCircle=null,watchId=null,disposed=false,lastGeocodeAt=0,lastGeocodePoint=null,lastStreet='';
  let firstPerson=true,followEnabled=true,lastHeading=null,gpsHeading=null,compassHeading=null,programmaticUpdate=false,orientationEventsBound=false;
  root.innerHTML=`
    <section class="patrol-map-page">
      <header class="patrol-map-heading"><div><span class="patrol-map-eyebrow">RECURSO EXCLUSIVO DO MASTER</span><h1>Mapa de patrulhamento</h1><p>Posição atual deste dispositivo, atualizada pelo GPS.</p></div><span class="patrol-gps-state" id="patrolGpsState">Aguardando GPS</span></header>
      <div class="patrol-map-toolbar"><span id="patrolAccuracy">Precisão: aguardando localização</span><div class="patrol-map-actions"><button type="button" class="button secondary small" id="patrolViewMode" aria-pressed="true">1ª pessoa</button><button type="button" class="button secondary small" id="patrolRecenter" disabled>Centralizar</button></div></div>
      <div class="patrol-map-canvas patrol-map-first-person" id="patrolLiveMap" role="application" aria-label="Mapa de patrulhamento com a localização atual do dispositivo"><div class="patrol-map-loading" id="patrolMapLoading">Obtendo localização do dispositivo…</div><div class="patrol-heading-indicator" id="patrolHeadingIndicator" aria-hidden="true">▲</div></div>
      <footer class="patrol-street-footer" aria-live="polite"><span>RUA / VIA ATUAL</span><strong id="patrolStreetName">AGUARDANDO LOCALIZAÇÃO</strong><small id="patrolAddressDetail">Permita o acesso à localização para iniciar o acompanhamento.</small></footer>
      <p class="patrol-map-privacy">A posição é obtida neste aparelho. O aplicativo não grava nem compartilha coordenadas com outros usuários. O mapa e a consulta do nome da via utilizam serviços externos de mapas e geocodificação.</p>
    </section>`;
  const $=selector=>root.querySelector(selector);
  const gpsState=$('#patrolGpsState'),accuracyText=$('#patrolAccuracy'),streetName=$('#patrolStreetName'),addressDetail=$('#patrolAddressDetail'),loading=$('#patrolMapLoading'),recenter=$('#patrolRecenter'),viewMode=$('#patrolViewMode'),mapElement=$('#patrolLiveMap'),headingIndicator=$('#patrolHeadingIndicator');
  const setState=(label,kind='')=>{gpsState.textContent=label;gpsState.dataset.state=kind};
  const showStreet=(street,detail='')=>{lastStreet=street||'';streetName.textContent=(lastStreet||'VIA NÃO IDENTIFICADA').toLocaleUpperCase('pt-BR');addressDetail.textContent=detail};
  const activeHeading=()=>gpsHeading??compassHeading??lastHeading??0;
  function updateModeUi(){
    mapElement.classList.toggle('patrol-map-first-person',firstPerson);
    viewMode.textContent=firstPerson?'1ª pessoa':'Visão norte';
    viewMode.setAttribute('aria-pressed',String(firstPerson));
    headingIndicator.hidden=!firstPerson;
  }
  function applyHeading(){
    if(!map||!firstPerson)return;
    const heading=activeHeading();
    if(Number.isFinite(heading)){lastHeading=heading;map.setBearing?.(heading)}
  }
  function centerForPoint(point){
    if(firstPerson){
      const heading=activeHeading();
      return destinationPoint(point,heading,32);
    }
    return [point.lat,point.lng];
  }
  function updateMapPosition(point,initial=false){
    if(!map||!followEnabled)return;
    programmaticUpdate=true;
    const center=centerForPoint(point);
    if(initial)map.setView(center,17,{animate:false});
    else map.setView(center,Math.max(map.getZoom(),17),{animate:false});
    if(firstPerson)applyHeading();
    programmaticUpdate=false;
  }
  async function requestCompassPermission(){
    const Orientation=window.DeviceOrientationEvent;
    if(typeof Orientation?.requestPermission==='function'){
      try{const permission=await Orientation.requestPermission();if(permission!=='granted')return false}catch{return false}
    }
    return true;
  }
  function bindOrientation(){
    if(orientationEventsBound)return;
    orientationEventsBound=true;
    const read=event=>{
      let heading=null;
      if(Number.isFinite(event.webkitCompassHeading))heading=event.webkitCompassHeading;
      else if(event.absolute===true&&Number.isFinite(event.alpha))heading=360-event.alpha;
      heading=normalizeHeading(heading);
      if(heading===null)return;
      compassHeading=heading;
      if(firstPerson&&(!Number.isFinite(gpsHeading)))applyHeading();
    };
    window.addEventListener('deviceorientationabsolute',read,true);
    window.addEventListener('deviceorientation',read,true);
  }
  async function reverseGeocode(point){
    const now=Date.now();
    if(now-lastGeocodeAt<12000&&lastGeocodePoint&&distanceMeters(lastGeocodePoint,point)<35)return;
    lastGeocodeAt=now;lastGeocodePoint=point;
    try{
      const url='https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat='+encodeURIComponent(point.lat)+'&lon='+encodeURIComponent(point.lng);
      const response=await fetch(url,{headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Consulta de endereço indisponível');
      const data=await response.json();
      if(disposed)return;
      const street=streetFromAddress(data),a=data.address||{};
      const detail=[a.house_number,a.suburb||a.neighbourhood,a.city||a.town||a.village].filter(Boolean).join(' · ');
      showStreet(street,detail||data.display_name||'');
    }catch{if(!disposed&&!lastStreet)showStreet('','Não foi possível identificar a via. A posição GPS continua ativa.')}
  }
  async function start(){
    if(!('geolocation' in navigator)){setState('GPS indisponível','error');loading.textContent='Este navegador não oferece geolocalização.';onError('Este navegador não oferece geolocalização.');return}
    if(!window.isSecureContext){setState('Conexão não segura','error');loading.textContent='A localização exige HTTPS.';onError('A localização exige uma conexão HTTPS.');return}
    try{
      const L=await loadLeaflet();if(disposed)return;
      // A rotação é opcional: falha no plugin nunca pode impedir a inicialização do GPS.
      void loadMapRotation().then(available=>{if(available&&!disposed&&firstPerson)applyHeading()});if(disposed)return;
      map=L.map('patrolLiveMap',{rotate:true,zoomControl:true,preferCanvas:true,touchRotate:false,dragRotate:false,shiftKeyRotate:false,rotateControl:false}).setView([-22.32,-49.07],15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map);
      const markerIcon=L.divIcon({className:'patrol-device-marker-wrap',html:'<span class="patrol-device-marker"><span></span></span>',iconSize:[34,42],iconAnchor:[17,21]});
      setState('Solicitando GPS','pending');
      map.on('dragstart',()=>{if(!programmaticUpdate)followEnabled=false});
      bindOrientation();
      viewMode.addEventListener('click',async()=>{
        firstPerson=!firstPerson;
        if(firstPerson){await requestCompassPermission();bindOrientation();gpsHeading=null}
        else{map.stopHeadingUp?.();map.setBearing?.(0)}
        updateModeUi();
        if(marker){followEnabled=true;const p=marker.getLatLng();updateMapPosition({lat:p.lat,lng:p.lng})}
      });
      recenter.addEventListener('click',()=>{if(marker&&map){followEnabled=true;const p=marker.getLatLng();updateMapPosition({lat:p.lat,lng:p.lng});map.invalidateSize()}});
      watchId=navigator.geolocation.watchPosition(position=>{
        if(disposed)return;
        const point={lat:position.coords.latitude,lng:position.coords.longitude},accuracy=Math.max(1,position.coords.accuracy||0);
        const latlng=[point.lat,point.lng],speed=Number(position.coords.speed||0);
        const heading=normalizeHeading(position.coords.heading);
        gpsHeading=speed>=1.2?heading:null;
        if(!marker){marker=L.marker(latlng,{icon:markerIcon,title:'Localização deste dispositivo',zIndexOffset:1000}).addTo(map);accuracyCircle=L.circle(latlng,{radius:accuracy,weight:1,fillOpacity:.08}).addTo(map)}
        else{marker.setLatLng(latlng);accuracyCircle.setLatLng(latlng).setRadius(accuracy)}
        if(firstPerson&&gpsHeading!==null)lastHeading=gpsHeading;
        if(!map._patrolHasFix){followEnabled=true;map._patrolHasFix=true;updateMapPosition(point,true)}
        else if(followEnabled)updateMapPosition(point);
        applyHeading();
        recenter.disabled=false;loading.hidden=true;setState('GPS ativo','good');
        accuracyText.textContent='Precisão estimada: '+Math.round(accuracy)+' m'+(gpsHeading!==null?' · Direção GPS ativa':compassHeading!==null?' · Bússola ativa':'');
        void reverseGeocode(point);
      },error=>{
        if(disposed)return;
        const messages={1:'Permissão de localização negada. Autorize o GPS nas configurações do navegador.',2:'Sinal de localização indisponível. Verifique o GPS do aparelho.',3:'Tempo esgotado ao obter a localização. Tentando novamente…'};
        const message=messages[error.code]||'Não foi possível obter a localização.';
        setState(error.code===3?'GPS aguardando':'GPS indisponível','error');loading.hidden=false;loading.textContent=message;onError(message);
      },{enableHighAccuracy:true,maximumAge:2000,timeout:20000});
      updateModeUi();
      setTimeout(()=>{if(!disposed)map.invalidateSize()},150);
    }catch(error){setState('Mapa indisponível','error');loading.hidden=false;loading.textContent=error.message||'Não foi possível iniciar o mapa.';onError(error.message||'Não foi possível iniciar o mapa.')}
  }
  void start();
  return ()=>{
    disposed=true;
    if(watchId!==null)navigator.geolocation.clearWatch(watchId);
    if(map){map.stopHeadingUp?.();map.remove();map=null}
    root.innerHTML='';
  };
}
