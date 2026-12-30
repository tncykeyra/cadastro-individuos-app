import { getPatrolLocationSnapshot, subscribePatrolLocation, startPatrolLocation } from './patrol-location.js';

const STORAGE_KEY='cadastro-current-street-v1';
const REFRESH_INTERVAL_MS=1000;
const STREET_CHANGE_MIN_DISTANCE_METERS=35;
let candidateStreet='',candidateNeighborhood='',candidateOrigin=null,candidateObservations=0;
let leases=0, timer=null, unsubscribe=()=>{}, lastPosition=null, pending=null, generation=0;
let snapshot=readSnapshot();

function readSnapshot(){
  try{
    const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    return value&&typeof value==='object'?{street:String(value.street||''),neighborhood:String(value.neighborhood||''),updatedAt:Number(value.updatedAt)||0}:{street:'',neighborhood:'',updatedAt:0};
  }catch{return {street:'',neighborhood:'',updatedAt:0}}
}
function publish(value){
  snapshot={street:String(value.street||'').trim(),neighborhood:String(value.neighborhood||'').trim(),updatedAt:Date.now()};
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot))}catch{}
  window.dispatchEvent(new CustomEvent('cadastro-current-street-change',{detail:snapshot}));
}
function normalizeStreetName(value){return String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\\s+/g,' ').trim()}
function distanceMeters(a,b){
  const rad=v=>v*Math.PI/180,dLat=rad(b.lat-a.lat),dLon=rad(b.lng-a.lng);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
export function isConfirmedStreetChange(currentStreet,nextStreet,origin,position,observations=1){
  if(!String(nextStreet||'').trim())return false;
  if(!String(currentStreet||'').trim()||normalizeStreetName(currentStreet)===normalizeStreetName(nextStreet))return true;
  return Boolean(origin&&position&&observations>=2&&distanceMeters(origin,position)>=STREET_CHANGE_MIN_DISTANCE_METERS);
}
function normalizeAddress(data){
  const a=data?.address||{};
  return {
    street:String(a.road||a.pedestrian||a.residential||a.footway||a.path||'').trim(),
    neighborhood:String(a.neighbourhood||a.suburb||a.quarter||a.city_district||a.borough||a.district||'').trim()
  };
}
async function resolve(position){
  if(!position||!Number.isFinite(Number(position.lat))||!Number.isFinite(Number(position.lng)))return snapshot;
  if(pending)return pending;
  const request=++generation;
  pending=(async()=>{
    try{
      const url='https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat='+encodeURIComponent(position.lat)+'&lon='+encodeURIComponent(position.lng);
      const response=await fetch(url,{headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Consulta de endereço indisponível');
      const address=normalizeAddress(await response.json());
      if(request!==generation||!address.street)return snapshot;
      if(!snapshot.street||normalizeStreetName(address.street)===normalizeStreetName(snapshot.street)){
        candidateStreet='';candidateNeighborhood='';candidateOrigin=null;candidateObservations=0;
        if(address.street!==snapshot.street||address.neighborhood!==snapshot.neighborhood)publish(address);
        return snapshot;
      }
      if(normalizeStreetName(address.street)!==normalizeStreetName(candidateStreet)){
        candidateStreet=address.street;candidateNeighborhood=address.neighborhood;candidateOrigin={lat:Number(position.lat),lng:Number(position.lng)};candidateObservations=1;
        return snapshot;
      }
      candidateObservations++;
      if(isConfirmedStreetChange(snapshot.street,address.street,candidateOrigin,position,candidateObservations)){
        publish({street:address.street,neighborhood:address.neighborhood||candidateNeighborhood});
        candidateStreet='';candidateNeighborhood='';candidateOrigin=null;candidateObservations=0;
      }
    }catch(error){console.warn('Não foi possível identificar a via atual:',error)}
    finally{pending=null}
    return snapshot;
  })();
  return pending;
}
export function getPatrolStreetSnapshot(){return {...snapshot}}
async function waitForFirstPosition(timeoutMs=20000){
  const current=getPatrolLocationSnapshot();
  if(current.position)return current.position;
  return new Promise(resolvePosition=>{
    let unsubscribePosition=()=>{};
    let settled=false;
    const finish=position=>{if(settled)return;settled=true;clearTimeout(timeout);unsubscribePosition();resolvePosition(position||null)};
    const timeout=setTimeout(()=>finish(null),timeoutMs);
    unsubscribePosition=subscribePatrolLocation(({position})=>{if(position)finish(position)});
  });
}
export async function refreshPatrolStreet(){
  const current=getPatrolLocationSnapshot();
  if(current.position)lastPosition=current.position;
  if(!lastPosition){
    await startPatrolLocation();
    const first=await waitForFirstPosition();
    if(first)lastPosition=first;
  }
  return resolve(lastPosition);
}
export function startPatrolStreetResolver(){
  leases++;
  if(leases===1){
    unsubscribe=subscribePatrolLocation(({position})=>{if(position){lastPosition=position}});
    const latest=getPatrolLocationSnapshot();if(latest.position)lastPosition=latest.position;
    void startPatrolLocation().then(()=>refreshPatrolStreet());
    timer=setInterval(()=>{void refreshPatrolStreet()},REFRESH_INTERVAL_MS);
  }
  return ()=>stopPatrolStreetResolver();
}
export function stopPatrolStreetResolver(){
  leases=Math.max(0,leases-1);
  if(leases===0){
    if(timer)clearInterval(timer);timer=null;
    unsubscribe();unsubscribe=()=>{};
  }
}
