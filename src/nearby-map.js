const NOMINATIM='https://nominatim.openstreetmap.org';
let leafletPromise=null,activeMap=null,watchId=null,nearbyState=null,lastGeoRequest=0,lastReverseAt=0,lastReverseCoords=null;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loadLeaflet(){
 if(leafletPromise)return leafletPromise;
 leafletPromise=new Promise((resolve,reject)=>{
  if(window.L){resolve(window.L);return}
  if(!document.querySelector('[data-leaflet-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.dataset.leafletCss='';document.head.append(link)}
  const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.onload=()=>resolve(window.L);script.onerror=()=>{leafletPromise=null;reject(new Error('Não foi possível carregar o mapa. Verifique a conexão.'))};document.head.append(script);
 });
 return leafletPromise;
}
const addressOf=p=>[p.address_primary,p.address_secondary,...(Array.isArray(p.additional_addresses)?p.additional_addresses:[])].map(x=>String(x||'').trim()).filter(Boolean)[0]||'';
function distanceKm(a,b){const r=6371,toRad=v=>v*Math.PI/180,dLat=toRad(b.lat-a.lat),dLon=toRad(b.lng-a.lng),x=Math.sin(dLat/2)**2+Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLon/2)**2;return 2*r*Math.asin(Math.sqrt(x))}
function status(text){const el=$('[data-nearby-status]');if(el)el.textContent=text}
async function nominatim(path){
 const wait=Math.max(0,1100-(Date.now()-lastGeoRequest));if(wait)await new Promise(r=>setTimeout(r,wait));lastGeoRequest=Date.now();
 const response=await fetch(NOMINATIM+path,{headers:{'Accept':'application/json'}});if(!response.ok)throw new Error('Serviço de geocodificação indisponível ('+response.status+').');return response.json();
}
function stopWatch(){if(watchId!==null&&navigator.geolocation)navigator.geolocation.clearWatch(watchId);watchId=null}
function clearMap(){stopWatch();if(activeMap){activeMap.remove();activeMap=null}nearbyState=null}
export async function renderNearbyMap(client,{cityId,cityName,onOpenPerson,resolvePhoto,canGeocode=true}){
 clearMap();
 const {data,error}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('city_id',cityId).is('archived_at',null).order('full_name').limit(2000);
 if(error)throw error;
 const records=data||[],located=records.filter(p=>Number.isFinite(Number(p.geo_latitude))&&Number.isFinite(Number(p.geo_longitude)));
 const unlocated=records.filter(p=>addressOf(p)&&!(Number.isFinite(Number(p.geo_latitude))&&Number.isFinite(Number(p.geo_longitude))));
 const list=unlocated.slice(0,100).map(p=>'<div class="nearby-unlocated-row"><span><strong>'+esc(p.full_name)+'</strong><small>'+esc(addressOf(p))+'</small></span>'+(canGeocode?'<button class="button secondary small" type="button" data-nearby-geocode="'+esc(p.id)+'">Localizar</button>':'')+'</div>').join('');
 return '<section class="nearby-page"><div class="nearby-toolbar"><label>Raio de busca<select id="nearbyRadius"><option value="1">1 km</option><option value="3" selected>3 km</option><option value="5">5 km</option><option value="10">10 km</option><option value="20">20 km</option></select></label><button class="button" id="nearbyLocate">Usar minha localização</button><button class="button secondary" id="nearbyLayer">Ver satélite</button></div><div id="nearbyMap" class="nearby-map" role="application" aria-label="Mapa de indivíduos próximos"></div><div class="nearby-stats"><strong id="nearbyCount">0 indivíduos no raio</strong><span id="nearbyDistance">Aguardando localização do aparelho</span></div><div class="nearby-address-footer"><small>RUA ATUAL</small><strong id="nearbyStreet">Aguardando GPS…</strong></div><section class="nearby-unlocated"><h2>Cadastros ainda sem coordenadas</h2><p>Foram encontrados '+unlocated.length+' indivíduos com endereço, mas sem posição no mapa. A localização é feita individualmente, somente ao tocar em “Localizar”.</p><div class="nearby-unlocated-list">'+(list||'<p>Não há endereços pendentes de localização.</p>')+'</div><p class="nearby-feedback" data-nearby-status role="status" aria-live="polite">O serviço externo receberá somente o endereço selecionado e o município, sem nome, CPF ou outros dados pessoais.</p></section></section>';
}
export async function wireNearbyMap(client,{cityId,cityName,onOpenPerson,resolvePhoto,canGeocode=true}){
 const L=await loadLeaflet(),root=$('#nearbyMap'),container=root?.closest('.nearby-page');if(!root||!container)return;
 const {data,error}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('city_id',cityId).is('archived_at',null).not('geo_latitude','is',null).not('geo_longitude','is',null).limit(2000);
 if(error)throw error;
 const records=data||[];nearbyState={client,cityId,cityName,onOpenPerson,resolvePhoto,records,user:null,radius:3,markers:[],layer:'street'};
 const streets=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
 const satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri'});
 activeMap=L.map(root,{zoomControl:true}).setView([-23.55,-46.63],12);streets.addTo(activeMap);
 const userIcon=L.divIcon({className:'nearby-user-marker',html:'<span></span>',iconSize:[22,22],iconAnchor:[11,11]});
 function updateMarkers(){
  nearbyState.markers.forEach(m=>activeMap.removeLayer(m));nearbyState.markers=[];
  if(!nearbyState.user)return;
  const visible=records.filter(p=>distanceKm(nearbyState.user,{lat:Number(p.geo_latitude),lng:Number(p.geo_longitude)})<=nearbyState.radius);
  visible.forEach(async p=>{
   const marker=L.marker([Number(p.geo_latitude),Number(p.geo_longitude)]).addTo(activeMap);
   const photo=p.photo_path?await resolvePhoto(p.photo_path).catch(()=> ''):'';
   if(!nearbyState||!activeMap)return;
   if(photo)marker.setIcon(L.divIcon({className:'nearby-person-marker',html:'<img src="'+esc(photo)+'" alt="">',iconSize:[42,42],iconAnchor:[21,21]}));
   marker.bindPopup('<div class="nearby-popup">'+(photo?'<img src="'+esc(photo)+'" alt="">':'')+'<strong>'+esc(p.full_name)+'</strong><button type="button" data-nearby-open="'+esc(p.id)+'">Abrir cadastro</button></div>');
   marker.addTo(activeMap);nearbyState.markers.push(marker);
  });
  const count=$('#nearbyCount');if(count)count.textContent=visible.length+' indivíduo(s) no raio de '+nearbyState.radius+' km';
  const dist=$('#nearbyDistance');if(dist)dist.textContent=visible.length+' de '+records.length+' indivíduos georreferenciados';
 }
 function setUser(lat,lng){
  nearbyState.user={lat,lng};
  if(!nearbyState.userMarker)nearbyState.userMarker=L.marker([lat,lng],{icon:userIcon}).addTo(activeMap).bindPopup('Sua localização atual');
  else nearbyState.userMarker.setLatLng([lat,lng]);
  if(!nearbyState.userCircle)nearbyState.userCircle=L.circle([lat,lng],{radius:nearbyState.radius*1000,color:'#2879d0',fillOpacity:.06}).addTo(activeMap);
  else nearbyState.userCircle.setLatLng([lat,lng]).setRadius(nearbyState.radius*1000);
  updateMarkers();
 }
 const radius=$('#nearbyRadius');radius?.addEventListener('change',()=>{nearbyState.radius=Number(radius.value)||3;if(nearbyState.userCircle)nearbyState.userCircle.setRadius(nearbyState.radius*1000);updateMarkers()});
 $('#nearbyLayer')?.addEventListener('click',()=>{if(nearbyState.layer==='street'){activeMap.removeLayer(streets);satellite.addTo(activeMap);nearbyState.layer='satellite';$('#nearbyLayer').textContent='Ver mapa'}else{activeMap.removeLayer(satellite);streets.addTo(activeMap);nearbyState.layer='street';$('#nearbyLayer').textContent='Ver satélite'}});
 async function locate(){
  if(!navigator.geolocation){status('Este aparelho não oferece geolocalização.');return}
  stopWatch();status('Ativando acompanhamento GPS em tempo real…');
  const onPosition=async pos=>{
   const {latitude,longitude}=pos.coords,first=!nearbyState.user;
   setUser(latitude,longitude);if(first)activeMap.setView([latitude,longitude],15);
   const moved=!lastReverseCoords||distanceKm({lat:latitude,lng:longitude},lastReverseCoords)>0.05;
   if(moved||Date.now()-lastReverseAt>120000){
    lastReverseAt=Date.now();lastReverseCoords={lat:latitude,lng:longitude};
    try{const data=await nominatim('/reverse?format=jsonv2&lat='+latitude+'&lon='+longitude+'&zoom=18&addressdetails=1');const a=data.address||{},street=[a.road,a.pedestrian,a.residential,a.suburb,a.neighbourhood].filter(Boolean).join(', ');$('#nearbyStreet').textContent=street||data.display_name||'Rua não identificada';}catch{$('#nearbyStreet').textContent='Localização obtida; rua não identificada'}
   }
   status('GPS em acompanhamento. Os indivíduos exibidos estão dentro do raio selecionado.');
  };
  watchId=navigator.geolocation.watchPosition(onPosition,err=>{status(err.code===1?'Permissão de localização negada. Autorize o GPS nas configurações do aparelho.':'Não foi possível obter o GPS. Ative a localização e tente novamente.')},{enableHighAccuracy:true,timeout:20000,maximumAge:5000});
 }
 $('#nearbyLocate')?.addEventListener('click',locate);
 container.addEventListener('click',async event=>{
  const open=event.target.closest('[data-nearby-open]');if(open){onOpenPerson(open.dataset.nearbyOpen);return}
  const geo=event.target.closest('[data-nearby-geocode]');if(!geo)return;
  let person=records.find(p=>p.id===geo.dataset.nearbyGeocode)||null;
  if(!person){const {data}=await client.from('people').select('id,full_name,photo_path,address_primary,address_secondary,additional_addresses,geo_latitude,geo_longitude').eq('id',geo.dataset.nearbyGeocode).eq('city_id',cityId).maybeSingle();if(!data)return;person=data}
  const address=addressOf(person);if(!address){status('Este cadastro não possui endereço para localizar.');return}
  geo.disabled=true;status('Consultando endereço selecionado no OpenStreetMap…');
  try{
   const q=encodeURIComponent(address+', '+cityName+', São Paulo, Brasil');
   const found=await nominatim('/search?format=jsonv2&limit=1&addressdetails=1&q='+q);
   if(!found.length)throw new Error('O endereço não foi localizado. Confira o logradouro e o município no cadastro.');
   const lat=Number(found[0].lat),lng=Number(found[0].lon);
   const saved=await client.from('people').update({geo_latitude:lat,geo_longitude:lng,geo_geocoded_at:new Date().toISOString()}).eq('id',person.id).eq('city_id',cityId);
   if(saved.error)throw saved.error;
   status('Coordenadas salvas para '+person.full_name+'. Atualize a página do mapa para exibir o marcador.');
   person.geo_latitude=lat;person.geo_longitude=lng;records.push(person);
   if(nearbyState.user)updateMarkers();
   geo.textContent='Localizado';geo.disabled=true;
  }catch(e){status(e.message||'Falha ao localizar endereço.');geo.disabled=false}
 });
 await locate();
}
export function destroyNearbyMap(){clearMap()}
