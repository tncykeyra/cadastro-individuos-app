import './master-live-patrol-map.css';

const LEAFLET_CSS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
let leafletPromise;
function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(leafletPromise)return leafletPromise;
  leafletPromise=new Promise((resolve,reject)=>{
    if(!document.querySelector('[data-patrol-leaflet-css]')){
      const link=document.createElement('link');link.rel='stylesheet';link.href=LEAFLET_CSS;link.dataset.patrolLeafletCss='';document.head.append(link);
    }
    let script=document.querySelector('[data-patrol-leaflet-js]');
    if(!script){script=document.createElement('script');script.src=LEAFLET_JS;script.async=true;script.dataset.patrolLeafletJs='';document.head.append(script)}
    script.addEventListener('load',()=>window.L?resolve(window.L):reject(new Error('A biblioteca do mapa não foi carregada.')),{once:true});
    script.addEventListener('error',()=>reject(new Error('Não foi possível carregar o mapa. Verifique a conexão.')),{once:true});
  });
  return leafletPromise;
}
function distanceMeters(a,b){
  const rad=v=>v*Math.PI/180, dLat=rad(b.lat-a.lat),dLon=rad(b.lng-a.lng);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
function streetFromAddress(address){
  if(!address)return '';
  const a=address.address||{};
  return a.road||a.pedestrian||a.residential||a.footway||a.path||a.neighbourhood||a.suburb||a.city_district||'';
}
export function mountMasterLivePatrolMap(root,{onError=()=>{}}={}){
  let map=null,marker=null,accuracyCircle=null,watchId=null,disposed=false,lastGeocodeAt=0,lastGeocodePoint=null,lastStreet='';
  root.innerHTML=`
    <section class="patrol-map-page">
      <header class="patrol-map-heading"><div><span class="patrol-map-eyebrow">RECURSO EXCLUSIVO DO MASTER</span><h1>Mapa de patrulhamento</h1><p>Posição atual deste dispositivo, atualizada pelo GPS.</p></div><span class="patrol-gps-state" id="patrolGpsState">Aguardando GPS</span></header>
      <div class="patrol-map-toolbar"><span id="patrolAccuracy">Precisão: aguardando localização</span><button type="button" class="button secondary small" id="patrolRecenter" disabled>Centralizar no dispositivo</button></div>
      <div class="patrol-map-canvas" id="patrolLiveMap" role="application" aria-label="Mapa com a localização atual do dispositivo"><div class="patrol-map-loading" id="patrolMapLoading">Obtendo localização do dispositivo…</div></div>
      <footer class="patrol-street-footer" aria-live="polite"><span>RUA / VIA ATUAL</span><strong id="patrolStreetName">AGUARDANDO LOCALIZAÇÃO</strong><small id="patrolAddressDetail">Permita o acesso à localização para iniciar o acompanhamento.</small></footer>
      <p class="patrol-map-privacy">A posição é obtida neste aparelho. O aplicativo não grava nem compartilha coordenadas com outros usuários. O mapa e a consulta do nome da via utilizam serviços externos de mapas e geocodificação.</p>
    </section>`;
  const $=selector=>root.querySelector(selector);
  const gpsState=$('#patrolGpsState'),accuracyText=$('#patrolAccuracy'),streetName=$('#patrolStreetName'),addressDetail=$('#patrolAddressDetail'),loading=$('#patrolMapLoading'),recenter=$('#patrolRecenter');
  const setState=(label,kind='')=>{gpsState.textContent=label;gpsState.dataset.state=kind};
  const showStreet=(street,detail='')=>{lastStreet=street||'';streetName.textContent=(lastStreet||'VIA NÃO IDENTIFICADA').toLocaleUpperCase('pt-BR');addressDetail.textContent=detail};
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
      const street=streetFromAddress(data);
      const a=data.address||{};
      const detail=[a.house_number,a.suburb||a.neighbourhood,a.city||a.town||a.village].filter(Boolean).join(' · ');
      showStreet(street,detail||data.display_name||'');
    }catch(error){if(!disposed&&!lastStreet)showStreet('', 'Não foi possível identificar a via. A posição GPS continua ativa.')}
  }
  async function start(){
    if(!('geolocation' in navigator)){setState('GPS indisponível','error');loading.textContent='Este navegador não oferece geolocalização.';onError('Este navegador não oferece geolocalização.');return}
    if(!window.isSecureContext){setState('Conexão não segura','error');loading.textContent='A localização exige HTTPS.';onError('A localização exige uma conexão HTTPS.');return}
    try{
      const L=await loadLeaflet();if(disposed)return;
      map=L.map('patrolLiveMap',{zoomControl:true,preferCanvas:true}).setView([-22.32,-49.07],15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map);
      const markerIcon=L.divIcon({className:'patrol-device-marker-wrap',html:'<span class="patrol-device-marker"></span>',iconSize:[26,26],iconAnchor:[13,13]});
      setState('Solicitando GPS','pending');
      watchId=navigator.geolocation.watchPosition(position=>{
        if(disposed)return;
        const point={lat:position.coords.latitude,lng:position.coords.longitude};
        const accuracy=Math.max(1,position.coords.accuracy||0);
        const latlng=[point.lat,point.lng];
        if(!marker){marker=L.marker(latlng,{icon:markerIcon,title:'Localização deste dispositivo'}).addTo(map);map.setView(latlng,17)}
        else marker.setLatLng(latlng);
        if(!accuracyCircle)accuracyCircle=L.circle(latlng,{radius:accuracy,weight:1,fillOpacity:.08}).addTo(map);else accuracyCircle.setLatLng(latlng).setRadius(accuracy);
        if(!map._patrolHasFix){map.setView(latlng,17);map._patrolHasFix=true}
        recenter.disabled=false;loading.hidden=true;setState('GPS ativo','good');
        accuracyText.textContent='Precisão estimada: '+Math.round(accuracy)+' m';
        void reverseGeocode(point);
      },error=>{
        if(disposed)return;
        const messages={1:'Permissão de localização negada. Autorize o GPS nas configurações do navegador.',2:'Sinal de localização indisponível. Verifique o GPS do aparelho.',3:'Tempo esgotado ao obter a localização. Tentando novamente…'};
        const message=messages[error.code]||'Não foi possível obter a localização.';
        setState(error.code===3?'GPS aguardando':'GPS indisponível','error');loading.hidden=false;loading.textContent=message;onError(message);
      },{enableHighAccuracy:true,maximumAge:2000,timeout:20000});
      recenter.addEventListener('click',()=>{if(marker&&map)map.setView(marker.getLatLng(),Math.max(map.getZoom(),17),{animate:true})});
      setTimeout(()=>{if(!disposed)map.invalidateSize()},150);
    }catch(error){setState('Mapa indisponível','error');loading.hidden=false;loading.textContent=error.message||'Não foi possível iniciar o mapa.';onError(error.message||'Não foi possível iniciar o mapa.')}
  }
  void start();
  return ()=>{
    disposed=true;
    if(watchId!==null)navigator.geolocation.clearWatch(watchId);
    if(map){map.remove();map=null}
    root.innerHTML='';
  };
}
