import './master-live-patrol-map.css';
import { getPatrolLocationSnapshot, subscribePatrolLocation } from './patrol-location.js';
import { startPatrolStreetResolver, getPatrolStreetSnapshot } from './patrol-street-resolver.js';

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
export function mountMasterLivePatrolMap(root,{onError=()=>{}}={}){
  let map=null,marker=null,accuracyCircle=null,referenceMarker=null,disposed=false,lastPosition=null,followDevice=true;
  let unsubscribeLocation=()=>{},releaseStreetResolver=()=>{};
  root.innerHTML=`
    <section class="patrol-map-page" aria-label="Mapa de patrulhamento">
      <div class="patrol-map-canvas" id="patrolLiveMap" role="application" aria-label="Mapa com a localização atual do dispositivo">
        <div class="patrol-map-loading" id="patrolMapLoading">Obtendo localização do dispositivo…</div>
        <div class="patrol-map-gps-status" id="patrolGpsStatus" data-state="searching" role="status" aria-live="polite"><span class="patrol-gps-dot"></span><span id="patrolGpsText">LOCALIZANDO GPS</span></div>
        <button class="patrol-map-center" id="patrolMapCenter" type="button" aria-label="Retomar acompanhamento da localização" title="Acompanhar dispositivo"><span aria-hidden="true">◎</span><span id="patrolMapCenterLabel">GPS seguindo</span></button>
      </div>
      <footer class="patrol-street-footer" aria-live="polite">
        <div class="patrol-street-address">
          <span class="patrol-street-coordinates" id="patrolCoordinates">COORDENADAS: AGUARDANDO GPS</span>
          <strong id="patrolStreetName">AGUARDANDO LOCALIZAÇÃO</strong>
          <span class="patrol-street-neighborhood" id="patrolStreetNumber">BAIRRO NÃO IDENTIFICADO</span>
          <span class="patrol-street-reference" id="patrolStreetReference" hidden></span>
        </div>
      </footer>
    </section>`;
  const $=selector=>root.querySelector(selector);
  const streetName=$('#patrolStreetName'),streetNeighborhood=$('#patrolStreetNumber'),streetReference=$('#patrolStreetReference'),coordinates=$('#patrolCoordinates'),loading=$('#patrolMapLoading');
  const gpsStatus=$('#patrolGpsStatus'),gpsText=$('#patrolGpsText'),centerButton=$('#patrolMapCenter');
  const renderStreet=({street,neighborhood,neighbourhood,reference,referenceLat,referenceLng}={})=>{
    const currentStreet=String(street||'').trim();
    streetName.textContent=currentStreet||'VIA NÃO IDENTIFICADA';
    const area=String(neighborhood||neighbourhood||'').trim();
    streetNeighborhood.textContent=area?area.toLocaleUpperCase('pt-BR'):'BAIRRO NÃO IDENTIFICADO';
    const landmark=String(reference||'').trim();
    streetReference.hidden=!landmark;
    streetReference.textContent=landmark?'PRÓXIMO A '+landmark.toLocaleUpperCase('pt-BR'):'';
    const lat=Number(referenceLat),lng=Number(referenceLng);
    if(map&&landmark&&referenceLat!==null&&referenceLat!==undefined&&referenceLng!==null&&referenceLng!==undefined&&Number.isFinite(lat)&&Number.isFinite(lng)){
      if(!referenceMarker)referenceMarker=window.L.marker([lat,lng],{title:'Ponto de referência: '+landmark}).addTo(map);
      else referenceMarker.setLatLng([lat,lng]);
      referenceMarker.bindPopup('<strong>'+landmark.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'</strong>');
    }else if(referenceMarker){map.removeLayer(referenceMarker);referenceMarker=null}
  };
  const handleStreetChange=event=>renderStreet(event.detail||getPatrolStreetSnapshot());
  window.addEventListener('cadastro-current-street-change',handleStreetChange);
  renderStreet(getPatrolStreetSnapshot());
  releaseStreetResolver=startPatrolStreetResolver();
  const setGpsStatus=(state,label)=>{gpsStatus.dataset.state=state;gpsText.textContent=label};
  const updateFollowControl=()=>{
    const label=$('#patrolMapCenterLabel');
    if(label)label.textContent=followDevice?'GPS seguindo':'Voltar a seguir';
    centerButton.setAttribute('aria-label',followDevice?'Acompanhamento automático ativo':'Retomar acompanhamento da localização');
    centerButton.title=followDevice?'O mapa acompanha o GPS':'Voltar a acompanhar o GPS';
    centerButton.dataset.follow=String(followDevice);
  };
  const centerOnPosition=()=>{
    if(!map||!lastPosition){onError('Aguardando sinal do GPS para centralizar o mapa.');return}
    followDevice=true;
    updateFollowControl();
    const target=[lastPosition.lat,lastPosition.lng];
    if(map.getZoom()<17)map.setZoom(17,{animate:true});
    map.panTo(target,{animate:true,duration:.4});
  };
  centerButton.addEventListener('click',centerOnPosition);
  updateFollowControl();
  const applyPosition=(position)=>{
    if(disposed||!position)return;
    lastPosition=position;
    coordinates.textContent=Number.isFinite(Number(position.lat))&&Number.isFinite(Number(position.lng))
      ?Number(position.lat).toFixed(6)+', '+Number(position.lng).toFixed(6)
      :'COORDENADAS INDISPONÍVEIS';
    if(!map)return;
    const point={lat:position.lat,lng:position.lng};
    const latlng=[point.lat,point.lng];
    const accuracy=Math.max(1,position.accuracy||0);
    const markerIcon=window.L.divIcon({className:'patrol-device-marker-wrap',html:'<span class="patrol-device-marker"></span>',iconSize:[26,26],iconAnchor:[13,13]});
    if(!marker)marker=window.L.marker(latlng,{icon:markerIcon,title:'Localização deste dispositivo'}).addTo(map);
    else marker.setLatLng(latlng);
    if(!accuracyCircle)accuracyCircle=window.L.circle(latlng,{radius:accuracy,weight:1,fillOpacity:.08}).addTo(map);
    else accuracyCircle.setLatLng(latlng).setRadius(accuracy);
    if(!map._patrolHasFix){map.setView(latlng,17);map._patrolHasFix=true}
    else if(followDevice){
      const center=map.getCenter();
      if(distanceMeters({lat:center.lat,lng:center.lng},point)>2)map.panTo(latlng,{animate:true,duration:.4});
    }
    loading.hidden=true;

  };
  function handleLocation(snapshot){
    if(disposed)return;
    const labels={searching:['searching','LOCALIZANDO GPS'],active:['active','GPS ATIVO'],lost:['lost','GPS SEM SINAL'],denied:['lost','PERMISSÃO NEGADA'],unsupported:['lost','GPS INDISPONÍVEL'],stopped:['searching','GPS PAUSADO']};
    const [state,label]=labels[snapshot.status]||labels.searching;
    setGpsStatus(state,label);
    if(snapshot.position){lastPosition=snapshot.position;if(map)applyPosition(snapshot.position)}
    else if(snapshot.status==='lost'||snapshot.status==='denied'||snapshot.status==='unsupported'){
      loading.hidden=false;
      loading.textContent=snapshot.status==='denied'?'Permissão de localização negada. Autorize o GPS nas configurações do navegador.':'Sinal de localização indisponível. Verifique o GPS do aparelho.';
    }
  }
  async function start(){
    if(!('geolocation' in navigator)){loading.textContent='Este navegador não oferece geolocalização.';onError('Este navegador não oferece geolocalização.');return}
    if(!window.isSecureContext){loading.textContent='A localização exige HTTPS.';onError('A localização exige uma conexão HTTPS.');return}
    try{
      const L=await loadLeaflet();if(disposed)return;
      map=L.map('patrolLiveMap',{zoomControl:true,preferCanvas:true}).setView([-22.32,-49.07],15);
      map.on('dragstart',()=>{followDevice=false;updateFollowControl()});
      // Camada gratuita OpenStreetMap, sem chave ou serviço de mapas pago.
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      }).addTo(map);
      unsubscribeLocation=subscribePatrolLocation(handleLocation);
      const snapshot=getPatrolLocationSnapshot();
      if(snapshot.position)applyPosition(snapshot.position);
      setTimeout(()=>{if(!disposed)map.invalidateSize()},150);
    }catch(error){loading.hidden=false;loading.textContent=error.message||'Não foi possível iniciar o mapa.';onError(error.message||'Não foi possível iniciar o mapa.')}
  }
  void start();
  return ()=>{
    disposed=true;
    unsubscribeLocation();
    window.removeEventListener('cadastro-current-street-change',handleStreetChange);
    releaseStreetResolver();
    if(map){map.remove();map=null}
    root.innerHTML='';
  };
}
