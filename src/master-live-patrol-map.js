import './master-live-patrol-map.css';
import { getPatrolLocationSnapshot, subscribePatrolLocation } from './patrol-location.js';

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
function addressFromReverseGeocode(result){
  const a=result?.address||{};
  const street=a.road||a.pedestrian||a.residential||a.footway||a.path||a.neighbourhood||a.suburb||a.city_district||'';
  const number=a.house_number||a.house_name||'';
  const neighbourhood=a.neighbourhood||a.suburb||a.quarter||a.city_district||a.borough||a.district||'';
  return {street,number,neighbourhood};
}

export function mountMasterLivePatrolMap(root,{onError=()=>{}}={}){
  let map=null,marker=null,accuracyCircle=null,disposed=false,lastGeocodeAt=0,lastGeocodePoint=null,lastStreet='',geocodeRequest=0,lastPosition=null,followDevice=true;
  let unsubscribeLocation=()=>{};
  root.innerHTML=`
    <section class="patrol-map-page" aria-label="Mapa de patrulhamento">
      <div class="patrol-map-canvas" id="patrolLiveMap" role="application" aria-label="Mapa com a localização atual do dispositivo">
        <div class="patrol-map-loading" id="patrolMapLoading">Obtendo localização do dispositivo…</div>
        <div class="patrol-map-gps-status" id="patrolGpsStatus" data-state="searching" role="status" aria-live="polite"><span class="patrol-gps-dot"></span><span id="patrolGpsText">LOCALIZANDO GPS</span></div>
        <button class="patrol-map-center" id="patrolMapCenter" type="button" aria-label="Retomar acompanhamento da localização" title="Acompanhar dispositivo"><span aria-hidden="true">◎</span><span id="patrolMapCenterLabel">GPS seguindo</span></button>
      </div>
      <footer class="patrol-street-footer" aria-live="polite">
        <div class="patrol-street-address"><strong id="patrolStreetName">AGUARDANDO LOCALIZAÇÃO</strong><span id="patrolStreetNumber">S/N • BAIRRO A CONFIRMAR</span></div>
      </footer>
    </section>`;
  const $=selector=>root.querySelector(selector);
  const streetName=$('#patrolStreetName'),streetNumber=$('#patrolStreetNumber'),loading=$('#patrolMapLoading');
  const gpsStatus=$('#patrolGpsStatus'),gpsText=$('#patrolGpsText'),centerButton=$('#patrolMapCenter');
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
  const showAddress=({street,number,neighbourhood}={})=>{
    lastStreet=street||'';
    streetName.textContent=(lastStreet||'VIA NÃO IDENTIFICADA').toLocaleUpperCase('pt-BR');
    const numberLabel=number?'Nº '+String(number).toLocaleUpperCase('pt-BR'):'S/N';
    const neighbourhoodLabel=neighbourhood?String(neighbourhood).toLocaleUpperCase('pt-BR'):'BAIRRO NÃO IDENTIFICADO';
    streetNumber.textContent=numberLabel+' • '+neighbourhoodLabel;
  };
  async function reverseGeocode(point){
    const now=Date.now();
    if(now-lastGeocodeAt<12000&&lastGeocodePoint&&distanceMeters(lastGeocodePoint,point)<35)return;
    lastGeocodeAt=now;lastGeocodePoint=point;
    const requestId=++geocodeRequest;
    try{
      const url='https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat='+encodeURIComponent(point.lat)+'&lon='+encodeURIComponent(point.lng);
      const response=await fetch(url,{headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Consulta de endereço indisponível');
      const data=await response.json();
      if(disposed||requestId!==geocodeRequest)return;
      showAddress(addressFromReverseGeocode(data));
    }catch(error){
      if(!disposed&&requestId===geocodeRequest&&!lastStreet)showAddress({street:'VIA NÃO IDENTIFICADA'});
    }
  }
  const applyPosition=(position)=>{
    if(!map||disposed||!position)return;
    lastPosition=position;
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
    void reverseGeocode(point);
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
      // Camada principal sem chave de API: CARTO Voyager, com OSM como alternativa.
      const voyager=L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',{
        maxZoom:20,
        subdomains:'abcd',
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>'
      });
      const openStreetMap=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      });
      voyager.addTo(map);
      L.control.layers({'Visual moderno':voyager,'OpenStreetMap':openStreetMap},null,{position:'topleft',collapsed:true}).addTo(map);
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
    if(map){map.remove();map=null}
    root.innerHTML='';
  };
}
