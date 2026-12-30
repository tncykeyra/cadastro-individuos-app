import { buildPatrolHistoryMapPoints } from './patrol-reference-data.js';
let leafletPromise;
function loadLeaflet(){
 if(window.L)return Promise.resolve(window.L);
 if(leafletPromise)return leafletPromise;
 leafletPromise=new Promise((resolve,reject)=>{
  if(!document.querySelector('[data-patrol-history-leaflet-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.dataset.patrolHistoryLeafletCss='';document.head.append(link)}
  let script=document.querySelector('[data-patrol-history-leaflet-js]');
  if(!script){script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.async=true;script.dataset.patrolHistoryLeafletJs='';document.head.append(script)}
  script.addEventListener('load',()=>window.L?resolve(window.L):reject(new Error('Biblioteca do mapa indisponível.')),{once:true});
  script.addEventListener('error',()=>reject(new Error('Não foi possível carregar o mapa do histórico.')),{once:true});
 });
 return leafletPromise;
}
export async function mountPatrolHistoryMap(root,entries){
 root.style.height='360px';root.style.minHeight='300px';root.textContent='Carregando mapa do trajeto…';
 const points=buildPatrolHistoryMapPoints(entries);
 if(!points.length){root.textContent='Este registro antigo não possui coordenadas de trajeto. A referência textual continua disponível no histórico.';return ()=>{}}
 try{
  const L=await loadLeaflet();root.innerHTML='<div class="patrol-history-map-canvas" style="height:100%;width:100%"></div>';
  const map=L.map(root.querySelector('.patrol-history-map-canvas'),{scrollWheelZoom:false});
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
  const route=points.map(p=>[p.lat,p.lng]);
  if(route.length>1)L.polyline(route,{color:'#176b43',weight:5,opacity:.85}).addTo(map);
  points.forEach((point,index)=>{
   const marker=L.circleMarker([point.lat,point.lng],{radius:6,weight:2}).addTo(map);
   marker.bindPopup('<strong>'+String(point.street||'Via não identificada').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</strong><br>'+new Date(point.recordedAt).toLocaleString('pt-BR'));
   if(point.reference&&Number.isFinite(point.referenceLat)&&Number.isFinite(point.referenceLng)){
    L.marker([point.referenceLat,point.referenceLng]).addTo(map).bindPopup('<strong>Referência: '+point.reference.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</strong>');
   }else if(index===0&&point.reference)marker.bindPopup('<strong>Referência: '+point.reference+'</strong>');
  });
  map.fitBounds(L.latLngBounds(route),{padding:[24,24],maxZoom:17});
  setTimeout(()=>map.invalidateSize(),100);
  return ()=>map.remove();
 }catch(error){root.textContent=error.message||'Falha ao abrir o mapa do histórico.';return ()=>{}}
}
