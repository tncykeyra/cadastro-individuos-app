import { getPatrolLocationSnapshot, subscribePatrolLocation, startPatrolLocation } from './patrol-location.js';
import { isStreetChangeConfirmed, matchPatrolRoad, normalizePatrolStreetName, distanceBetweenPositionsMeters } from './patrol-road-change.js';

const STORAGE_KEY='cadastro-current-street-v1';
const REFRESH_INTERVAL_MS=1000;
const OVERPASS_URL='https://overpass-api.de/api/interpreter';
const NETWORK_RADIUS_METERS=160;
const NETWORK_REFRESH_DISTANCE_METERS=95;
const NETWORK_REFRESH_INTERVAL_MS=15000;
const NETWORK_CACHE_MAX_AGE_MS=120000;
let candidateStreet='',candidateNeighborhood='',candidateOrigin=null,candidateObservations=0;
let leases=0,timer=null,unsubscribe=()=>{},lastPosition=null,pending=null;
let positionHistory=[],roadNetwork=[],networkCenter=null,lastNetworkFetchAt=0,networkFetchPending=null;
let snapshot=readSnapshot();

function readSnapshot(){
  try{
    const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    return value&&typeof value==='object'?{street:String(value.street||''),neighborhood:String(value.neighborhood||''),updatedAt:Number(value.updatedAt)||0,verified:value.verified===true}:{street:'',neighborhood:'',updatedAt:0,verified:false};
  }catch{return {street:'',neighborhood:'',updatedAt:0,verified:false}}
}
function publish(value){
  snapshot={street:String(value.street||'').trim(),neighborhood:String(value.neighborhood||'').trim(),updatedAt:Date.now(),verified:true};
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot))}catch{}
  window.dispatchEvent(new CustomEvent('cadastro-current-street-change',{detail:snapshot}));
}
function addPosition(position){
  if(!position)return;
  const last=positionHistory[positionHistory.length-1];
  if(!last||Number(position.timestamp)!==Number(last.timestamp)){
    if(!last||distanceBetweenPositionsMeters(last,position)>=2)positionHistory.push({...position});
    else positionHistory[positionHistory.length-1]={...position};
  }
  const cutoff=Date.now()-60000;
  positionHistory=positionHistory.filter(item=>(Number(item.timestamp)||0)>=cutoff).slice(-8);
}
async function loadRoadNetwork(position){
  const now=Date.now();
  const insideCache=networkCenter&&distanceBetweenPositionsMeters(networkCenter,position)<=NETWORK_REFRESH_DISTANCE_METERS&&roadNetwork.length&&now-lastNetworkFetchAt<NETWORK_CACHE_MAX_AGE_MS;
  if(insideCache)return roadNetwork;
  if(networkFetchPending)return networkFetchPending;
  if(now-lastNetworkFetchAt<NETWORK_REFRESH_INTERVAL_MS&&roadNetwork.length)return roadNetwork;
  lastNetworkFetchAt=now;
  const query='[out:json][timeout:12];way(around:'+NETWORK_RADIUS_METERS+','+Number(position.lat)+','+Number(position.lng)+')["highway"]["name"];out tags geom;';
  networkFetchPending=(async()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),14000);
    try{
      const response=await fetch(OVERPASS_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8',Accept:'application/json'},body:'data='+encodeURIComponent(query),signal:controller.signal});
      if(!response.ok)throw new Error('Base cartográfica indisponível ('+response.status+')');
      const data=await response.json();
      const ways=(data.elements||[]).filter(item=>item.type==='way'&&item.tags?.name&&Array.isArray(item.geometry)&&item.geometry.length>1);
      if(!ways.length)throw new Error('Nenhum segmento de via identificado nesta área');
      roadNetwork=ways;networkCenter={lat:Number(position.lat),lng:Number(position.lng)};
      return roadNetwork;
    }finally{clearTimeout(timeout);networkFetchPending=null}
  })();
  try{return await networkFetchPending}catch(error){console.warn('Não foi possível atualizar os segmentos de vias do mapa:',error);return roadNetwork}
}
async function resolve(position){
  if(!position||!Number.isFinite(Number(position.lat))||!Number.isFinite(Number(position.lng)))return snapshot;
  if(pending)return pending;
  addPosition(position);
  pending=(async()=>{
    try{
      const ways=await loadRoadNetwork(position);
      if(!ways.length||!networkCenter||distanceBetweenPositionsMeters(networkCenter,position)>NETWORK_RADIUS_METERS)return snapshot;
      const match=matchPatrolRoad(position,positionHistory,ways,snapshot.street);
      if(!match||match.ambiguous)return snapshot;
      const normalized=normalizePatrolStreetName(match.street);
      if(!snapshot.street||normalized===normalizePatrolStreetName(snapshot.street)){
        candidateStreet='';candidateNeighborhood='';candidateOrigin=null;candidateObservations=0;
        const neighborhood=match.neighborhood||snapshot.neighborhood;
        if(!snapshot.verified||match.street!==snapshot.street||neighborhood!==snapshot.neighborhood)publish({street:match.street,neighborhood});
        return snapshot;
      }
      if(normalized!==normalizePatrolStreetName(candidateStreet)){
        candidateStreet=match.street;candidateNeighborhood=match.neighborhood;candidateOrigin={lat:Number(position.lat),lng:Number(position.lng)};candidateObservations=1;
        return snapshot;
      }
      candidateObservations++;
      if(isStreetChangeConfirmed(snapshot.street,match.street,candidateOrigin,position,candidateObservations,10)){
        publish({street:match.street,neighborhood:match.neighborhood||candidateNeighborhood||snapshot.neighborhood});
        candidateStreet='';candidateNeighborhood='';candidateOrigin=null;candidateObservations=0;
      }
    }catch(error){console.warn('Não foi possível identificar a via atual:',error)}
    return snapshot;
  })();
  try{return await pending}finally{pending=null}
}
export function getPatrolStreetSnapshot(){return {...snapshot}}
async function waitForFirstPosition(timeoutMs=20000){
  const current=getPatrolLocationSnapshot();
  if(current.position)return current.position;
  return new Promise(resolvePosition=>{
    let unsubscribePosition=()=>{},settled=false;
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
    unsubscribe=subscribePatrolLocation(({position})=>{if(position)lastPosition=position});
    const latest=getPatrolLocationSnapshot();if(latest.position)lastPosition=latest.position;
    void startPatrolLocation().then(()=>refreshPatrolStreet());
    timer=setInterval(()=>{void refreshPatrolStreet()},REFRESH_INTERVAL_MS);
  }
  return ()=>stopPatrolStreetResolver();
}
export function stopPatrolStreetResolver(){
  leases=Math.max(0,leases-1);
  if(leases===0){
    if(timer)clearInterval(timer);timer=null;unsubscribe();unsubscribe=()=>{};
  }
}
