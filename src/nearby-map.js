import { Capacitor } from '@capacitor/core';
import { subscribePatrolLocation } from './patrol-location.js';

const NOMINATIM='https://nominatim.openstreetmap.org';
let leafletPromise=null,activeMap=null,watchId=null,nearbyState=null,lastGeoRequest=0,lastReverseAt=0,lastReverseCoords=null,lastPosition=null,patrolUnsubscribe=null,reverseRequestId=0;\nconst STREET_STORAGE_KEY='cadastro-current-street-v1';\nfunction publishDisplayedStreet(value){\n const street=String(value||'').trim();\n if(!street||/aguardando|buscando|gps ativo|identificando|não foi possível|não disponível|sinal impreciso/i.test(street))return;\n const payload={street,updatedAt:Date.now()};\n try{localStorage.setItem(STREET_STORAGE_KEY,JSON.stringify(payload))}catch{}\n try{window.dispatchEvent(new CustomEvent('cadastro:street-updated',{detail:payload}))}catch{}\n}
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loadLeaflet(){
 if(leafletPromise)return leafletPromise;
 leafletPromise=new Promise((resolve,reject)=>{
  const loadPlugin=()=>{if(window.L?.Map?.prototype?.setBearing){resolve(window.L);return}const plugin=document.createElement('script');plugin.src='https://unpkg.com/leaflet-rotate@0.2.8/dist/leaflet-rotate.js';plugin.onload=()=>resolve(window.L);plugin.onerror=()=>resolve(window.L)};
  if(window.L){loadPlugin();return}
  if(!document.querySelector('[data-leaflet-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.dataset.leafletCss='';document.head.append(link)}
  const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';let settled=false;const timer=setTimeout(()=>{if(settled)return;settled=true;leafletPromise=null;reject(new Error('O mapa não carregou. Verifique a conexão de internet e tente novamente.'))},10000);script.onload=()=>{if(settled)return;settled=true;clearTimeout(timer);loadPlugin()};script.onerror=()=>{if(settled)return;settled=true;clearTimeout(timer);leafletPromise=null;reject(new Error('Não foi possível carregar o mapa. Verifique a conexão.'))};document.head.append(script);
 });
 return leafletPromise;
}
const addressOf=p=>[p.address_primary,p.address_secondary,...(Array.isArray(p.additional_addresses)?p.additional_addresses:[])].map(x=>String(x||'').trim()).filter(Boolean)[0]||'';
function distanceKm(a,b){const r=6371,toRad=v=>v*Math.PI/180,dLat=toRad(b.lat-a.lat),dLon=toRad(b.lng-a.lng),x=Math.sin(dLat/2)**2+Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLon/2)**2;return 2*r*Math.asin(Math.sqrt(x))}
function bearingBetween(a,b){const r=Math.PI/180,y=Math.sin((b.lng-a.lng)*r)*Math.cos(b.lat*r),x=Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos((b.lng-a.lng)*r);return (Math.atan2(y,x)*180/Math.PI+360)%360}
function status(text){const el=$('[data-nearby-status]');if(el)el.textContent=text;const street=$('#nearbyStreet');if(street&&street.textContent==='Aguardando GPS…'&&/GPS|localiza|posição/i.test(text))street.textContent=text}
async function nominatim(path){const wait=Math.max(0,1100-(Date.now()-lastGeoRequest));if(wait)await new Promise(r=>setTimeout(r,wait));lastGeoRequest=Date.now();const response=await fetch(NOMINATIM+path,{headers:{'Accept':'application/json'},signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Serviço de geocodificação indisponível ('+response.status+').');return response.json()}
function stopWatch(){if(watchId!==null&&navigator.geolocation)navigator.geolocation.clearWatch(watchId);watchId=null}
function clearMap(){stopWatch();if(patrolUnsubscribe){patrolUnsubscribe();patrolUnsubscribe=null}if(activeMap){activeMap.remove();activeMap=null}nearbyState=null;lastPosition=null}
export async function renderNearbyMap(client,{cityId,cityName,onOpenPerson,resolvePhoto,canGeocode=true}){
 clearMap();
 const {data,error}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('city_id',cityId).is('archived_at',null).order('full_name').limit(2000);
 if(error)throw error;
 const records=data||[],located=records.filter(p=>Number.isFinite(Number(p.geo_latitude))&&Number.isFinite(Number(p.geo_longitude))),unlocated=records.filter(p=>addressOf(p)&&!(Number.isFinite(Number(p.geo_latitude))&&Number.isFinite(Number(p.geo_longitude))));
 const list=unlocated.slice(0,100).map(p=>'<div class="nearby-unlocated-row"><span><strong>'+esc(p.full_name)+'</strong><small>'+esc(addressOf(p))+'</small></span>'+(canGeocode?'<button class="button secondary small" type="button" data-nearby-geocode="'+esc(p.id)+'">Localizar</button>':'')+'</div>').join('');
 return '<section class="nearby-page patrol-mode"><div class="patrol-topbar"><div><small>ACOMPANHAMENTO GPS</small><strong id="nearbyGpsStatus">Aguardando localização…</strong></div><button class="patrol-control" id="nearbyLayer" type="button">Satélite</button><button class="patrol-control" id="nearbyRecenter" type="button" aria-label="Centralizar viatura">◎</button></div><div id="nearbyMap" class="nearby-map patrol-map" role="application" aria-label="Mapa em primeira pessoa durante patrulhamento"></div><div class="patrol-bottom"><div class="patrol-street"><small>VOCÊ ESTÁ EM</small><strong id="nearbyStreet">Aguardando GPS…</strong><span id="nearbyDistance">Obtendo posição do dispositivo</span></div><div class="patrol-actions"><label>Raio<select id="nearbyRadius"><option value="1">1 km</option><option value="3" selected>3 km</option><option value="5">5 km</option><option value="10">10 km</option><option value="20">20 km</option></select></label><button class="patrol-control" id="nearbyLocate" type="button">Retomar GPS</button></div></div><details class="nearby-unlocated"><summary>Indivíduos próximos e cadastros sem localização</summary><strong id="nearbyCount">0 indivíduos no raio</strong><p>Cadastros com coordenadas aparecem no mapa. Endereços pendentes podem ser geocodificados individualmente.</p><div class="nearby-unlocated-list">'+(list||'<p>Não há endereços pendentes de localização.</p>')+'</div><p class="nearby-feedback" data-nearby-status role="status" aria-live="polite">O serviço externo receberá somente o endereço selecionado e o município, sem nome, CPF ou outros dados pessoais.</p></details></section>';
}
export async function wireNearbyMap(client,{cityId,cityName,onOpenPerson,resolvePhoto,canGeocode=true}){
 const root=$('#nearbyMap'),container=root?.closest('.nearby-page');if(!root||!container)return;let L;try{L=await loadLeaflet()}catch(error){const gps=$('#nearbyGpsStatus'),street=$('#nearbyStreet');if(gps)gps.textContent='Falha ao carregar o mapa';if(street)street.textContent='Não foi possível abrir o mapa. Verifique a internet e toque em Retomar GPS.';const mapError=document.createElement('div');mapError.className='patrol-map-error';mapError.textContent=error.message||'Falha ao carregar o mapa.';root.replaceWith(mapError);return}
 const {data,error}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('city_id',cityId).is('archived_at',null).not('geo_latitude','is',null).not('geo_longitude','is',null).limit(2000);if(error)throw error;
 const records=data||[];nearbyState={client,cityId,cityName,onOpenPerson,resolvePhoto,records,user:null,radius:3,markers:[],layer:'street',following:true,heading:0};
 const streets=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:20,attribution:'© OpenStreetMap contributors'}),satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri'});
 activeMap=L.map(root,{zoomControl:false,rotate:true,bearing:0,touchRotate:false}).setView([-23.55,-46.63],16);streets.addTo(activeMap);
 const vehicleIcon=heading=>L.divIcon({className:'patrol-vehicle-marker',html:'<span class="patrol-vehicle-arrow" style="transform:rotate('+(Number.isFinite(heading)?heading:0)+'deg)">▲</span><span class="patrol-vehicle-car">🚓</span>',iconSize:[54,62],iconAnchor:[27,31]});
 function updateMarkers(){
  nearbyState.markers.forEach(m=>activeMap.removeLayer(m));nearbyState.markers=[];
  if(!nearbyState.user)return;
  const visible=records.filter(p=>distanceKm(nearbyState.user,{lat:Number(p.geo_latitude),lng:Number(p.geo_longitude)})<=nearbyState.radius);
  visible.forEach(async p=>{const marker=L.marker([Number(p.geo_latitude),Number(p.geo_longitude)]).addTo(activeMap);const photo=p.photo_path?await resolvePhoto(p.photo_path).catch(()=> ''):'';if(!nearbyState||!activeMap)return;if(photo)marker.setIcon(L.divIcon({className:'nearby-person-marker',html:'<img src="'+esc(photo)+'" alt="">',iconSize:[42,42],iconAnchor:[21,21]}));marker.bindPopup('<div class="nearby-popup">'+(photo?'<img src="'+esc(photo)+'" alt="">':'')+'<strong>'+esc(p.full_name)+'</strong><button type="button" data-nearby-open="'+esc(p.id)+'">Abrir cadastro</button></div>');marker.addTo(activeMap);nearbyState.markers.push(marker)});
  const count=$('#nearbyCount');if(count)count.textContent=visible.length+' indivíduo(s) no raio de '+nearbyState.radius+' km';
  const dist=$('#nearbyDistance');if(dist)dist.textContent=visible.length+' indivíduos georreferenciados no raio selecionado';
 }
 function setUser(lat,lng,heading,speed){
  const previous=nearbyState.user;nearbyState.user={lat,lng};
  if(Number.isFinite(heading)&&heading>=0&&speed>1.2)nearbyState.heading=heading;
  else if(previous&&distanceKm(previous,nearbyState.user)>0.002)nearbyState.heading=bearingBetween(previous,nearbyState.user);
  if(!nearbyState.userMarker)nearbyState.userMarker=L.marker([lat,lng],{icon:vehicleIcon(nearbyState.heading),interactive:false,zIndexOffset:1000}).addTo(activeMap);
  else{nearbyState.userMarker.setLatLng([lat,lng]);nearbyState.userMarker.setIcon(vehicleIcon(nearbyState.heading))}
  if(typeof activeMap.setBearing==='function')activeMap.setBearing(0);
  if(nearbyState.following)activeMap.setView([lat,lng],Math.max(activeMap.getZoom(),17),{animate:false})
  updateMarkers();
 }
 const radius=$('#nearbyRadius');radius?.addEventListener('change',()=>{nearbyState.radius=Number(radius.value)||3;updateMarkers()});
 $('#nearbyLayer')?.addEventListener('click',()=>{if(nearbyState.layer==='street'){activeMap.removeLayer(streets);satellite.addTo(activeMap);nearbyState.layer='satellite';$('#nearbyLayer').textContent='Mapa'}else{activeMap.removeLayer(satellite);streets.addTo(activeMap);nearbyState.layer='street';$('#nearbyLayer').textContent='Satélite'}});
 activeMap.on('dragstart',()=>{if(nearbyState)nearbyState.following=false});
 function resumeFollow(){nearbyState.following=true;if(typeof activeMap.setBearing==='function')activeMap.setBearing(0);if(nearbyState.user)activeMap.setView([nearbyState.user.lat,nearbyState.user.lng],17,{animate:true})}
 $('#nearbyRecenter')?.addEventListener('click',resumeFollow);$('#nearbyLocate')?.addEventListener('click',()=>{resumeFollow();locate()});
 async function locate(){
  const gpsStatus=()=>$('#nearbyGpsStatus');
  if(!navigator.geolocation){if(gpsStatus())gpsStatus().textContent='GPS indisponível';const street=$('#nearbyStreet');if(street)street.textContent='Geolocalização não disponível neste navegador';status('Abra o aplicativo em uma conexão segura e permita o acesso à localização.');return}
  stopWatch();let firstFix=false,watchStartedAt=Date.now();
  const gps=gpsStatus(),street=$('#nearbyStreet');
  if(gps)gps.textContent='Solicitando posição do aparelho…';
  if(street)street.textContent='Buscando sua localização…';
  status('Solicitando localização de alta precisão. Confira se o GPS do aparelho está ligado.');
  const errorMessage=err=>err?.code===1?'Permissão de localização negada. Autorize a localização para este aplicativo/navegador nas configurações do Android.':err?.code===2?'O aparelho não conseguiu determinar a posição. Ative o GPS, saia de locais fechados e tente novamente.':err?.code===3?'O GPS demorou para responder. Mantenha a localização ligada e aguarde uma nova tentativa.':'Não foi possível obter a localização do aparelho.';
  const onPosition=async pos=>{
   if(!nearbyState||!activeMap)return;
   const {latitude,longitude,heading,speed,accuracy}=pos.coords;
   if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return;
   const first=!nearbyState.user;firstFix=true;setUser(latitude,longitude,heading,speed);const immediateStreet=$('#nearbyStreet');if(first&&immediateStreet)immediateStreet.textContent='Posição obtida · identificando a rua…';
   const currentGps=gpsStatus();if(currentGps)currentGps.textContent='GPS ativo · precisão '+(Number.isFinite(accuracy)?Math.round(accuracy)+' m':'disponível')+(Number.isFinite(speed)&&speed>=0?' · '+(speed*3.6).toFixed(0)+' km/h':'');
   if(Number.isFinite(accuracy)&&accuracy>50){const currentStreet=$('#nearbyStreet');if(currentStreet)currentStreet.textContent='Sinal impreciso ('+Math.round(accuracy)+' m). Aguardando GPS mais preciso…';status('A posição recebida tem baixa precisão. O endereço da rua não será atualizado até melhorar o sinal.');return}
   const moved=!lastReverseCoords||distanceKm({lat:latitude,lng:longitude},lastReverseCoords)>0.03;
   if(moved||Date.now()-lastReverseAt>90000){
    lastReverseAt=Date.now();lastReverseCoords={lat:latitude,lng:longitude};
    try{
     const data=await nominatim('/reverse?format=jsonv2&lat='+latitude+'&lon='+longitude+'&zoom=18&addressdetails=1');
     const a=data.address||{},road=a.road||a.pedestrian||a.residential||a.footway||a.path||'',district=a.suburb||a.neighbourhood||a.city_district||'',streetName=[road,district].filter(Boolean).join(' · ');
     const currentStreet=$('#nearbyStreet');const displayedStreet=streetName||data.name||data.display_name||'Rua não identificada';if(currentStreet)currentStreet.textContent=displayedStreet;try{localStorage.setItem('cadastro-current-street-v1',JSON.stringify({street:displayedStreet,updatedAt:Date.now()}))}catch{}
    }catch(e){const currentStreet=$('#nearbyStreet');if(currentStreet)currentStreet.textContent='GPS ativo · não foi possível consultar o nome da rua';status('Posição obtida. A consulta do nome da rua falhou; verifique a conexão com a internet.')}
   }
   status('Acompanhamento GPS ativo.');if(first&&nearbyState.following)activeMap.setZoom(17);
  };
  const onError=err=>{
   const message=errorMessage(err),currentGps=gpsStatus(),currentStreet=$('#nearbyStreet');
   if(!firstFix){if(currentGps)currentGps.textContent=err?.code===1?'Permissão negada':'Aguardando sinal GPS';if(currentStreet)currentStreet.textContent=message;status(message)}
   else status('O sinal GPS oscilou. Mantendo a última posição conhecida enquanto o aparelho tenta atualizar.');
  };
  if(Capacitor.isNativePlatform()){
   // O APK deve consumir o GPS nativo compartilhado (incluindo o serviço em primeiro plano).
   // Não usar navigator.geolocation no WebView: ele pode retornar apenas a posição aproximada da rede.
   if(patrolUnsubscribe)patrolUnsubscribe();
   patrolUnsubscribe=subscribePatrolLocation(snapshot=>{
    if(!nearbyState||!activeMap)return;
    if(snapshot.status==='active'&&snapshot.position){
     const p=snapshot.position;
     onPosition({coords:{latitude:p.lat,longitude:p.lng,accuracy:p.accuracy,heading:p.heading,speed:p.speed},timestamp:p.timestamp});
    }else if(snapshot.status==='denied'||snapshot.status==='lost'){
     onError({code:snapshot.status==='denied'?1:2});
    }
   });
  }else{
   if(!navigator.geolocation){onError({code:2});return}
   navigator.geolocation.getCurrentPosition(onPosition,onError,{enableHighAccuracy:true,timeout:20000,maximumAge:0});
   watchId=navigator.geolocation.watchPosition(onPosition,onError,{enableHighAccuracy:true,timeout:30000,maximumAge:0});
  }
  setTimeout(()=>{if(!firstFix&&nearbyState&&Date.now()-watchStartedAt>=20000){const currentGps=gpsStatus(),currentStreet=$('#nearbyStreet');if(currentGps)currentGps.textContent='GPS sem resposta';if(currentStreet)currentStreet.textContent='Ainda não recebemos uma posição precisa. Ative a localização precisa e tente em área aberta.';status('Sem posição precisa. Verifique a permissão de localização precisa do Android e o sinal GPS.')}},20500);
 }
 activeMap.on('click',()=>{if(nearbyState)nearbyState.following=false});
 container.addEventListener('click',async event=>{
  const open=event.target.closest('[data-nearby-open]');if(open){onOpenPerson(open.dataset.nearbyOpen);return}
  const geo=event.target.closest('[data-nearby-geocode]');if(!geo)return;
  let person=records.find(p=>p.id===geo.dataset.nearbyGeocode)||null;if(!person){const {data}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('id',geo.dataset.nearbyGeocode).eq('city_id',cityId).maybeSingle();if(!data)return;person=data}
  const address=addressOf(person);if(!address){status('Este cadastro não possui endereço para localizar.');return}
  geo.disabled=true;status('Consultando endereço selecionado no OpenStreetMap…');
  try{const q=encodeURIComponent(address+', '+cityName+', São Paulo, Brasil'),found=await nominatim('/search?format=jsonv2&limit=1&addressdetails=1&q='+q);if(!found.length)throw new Error('O endereço não foi localizado. Confira o logradouro e o município no cadastro.');const lat=Number(found[0].lat),lng=Number(found[0].lon),saved=await client.from('people').update({geo_latitude:lat,geo_longitude:lng,geo_geocoded_at:new Date().toISOString()}).eq('id',person.id).eq('city_id',cityId);if(saved.error)throw saved.error;status('Coordenadas salvas para '+person.full_name+'.');person.geo_latitude=lat;person.geo_longitude=lng;records.push(person);if(nearbyState.user)updateMarkers();geo.textContent='Localizado';geo.disabled=true}catch(e){status(e.message||'Falha ao localizar endereço.');geo.disabled=false}
 });
 await locate();
}
export function destroyNearbyMap(){clearMap()}
