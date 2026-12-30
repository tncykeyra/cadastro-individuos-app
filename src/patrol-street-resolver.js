import { getPatrolLocationSnapshot, subscribePatrolLocation, startPatrolLocation } from './patrol-location.js';
import { extractPatrolStreetName, normalizePatrolStreetName } from './patrol-road-change.js';
const STORAGE_KEY='cadastro-current-street-v1';
const REFRESH_INTERVAL_MS=5000,MIN_REQUEST_INTERVAL_MS=5000;
const REVERSE_URL='https://nominatim.openstreetmap.org/reverse';
let leases=0,timer=null,unsubscribe=()=>{},lastPosition=null,pending=null,lastRequestAt=0,candidateStreet='',candidateNeighborhood='',candidateCount=0;
let snapshot=readSnapshot();
function readSnapshot(){
  try{const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');return value&&typeof value==='object'?{street:String(value.street||''),neighborhood:String(value.neighborhood||''),updatedAt:Number(value.updatedAt)||0}:{street:'',neighborhood:'',updatedAt:0}}
  catch{return {street:'',neighborhood:'',updatedAt:0}}
}
function publish(value){
  snapshot={street:String(value.street||'').trim(),neighborhood:String(value.neighborhood||'').trim(),updatedAt:Date.now()};
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot))}catch{}
  window.dispatchEvent(new CustomEvent('cadastro-current-street-change',{detail:{...snapshot}}));
}
async function waitForFirstPosition(timeoutMs=20000){
  const current=getPatrolLocationSnapshot();if(current.position)return current.position;
  return new Promise(resolvePosition=>{
    let unsubscribePosition=()=>{},settled=false;
    const finish=position=>{if(settled)return;settled=true;clearTimeout(timeout);unsubscribePosition();resolvePosition(position||null)};
    const timeout=setTimeout(()=>finish(null),timeoutMs);
    unsubscribePosition=subscribePatrolLocation(({position})=>{if(position)finish(position)});
  });
}
async function resolve(position){
  if(!position||!Number.isFinite(Number(position.lat))||!Number.isFinite(Number(position.lng)))return snapshot;
  if(pending)return pending;
  const now=Date.now();
  if(now-lastRequestAt<MIN_REQUEST_INTERVAL_MS)return snapshot;
  lastRequestAt=now;
  pending=(async()=>{
    const params=new URLSearchParams({format:'jsonv2',lat:String(position.lat),lon:String(position.lng),zoom:'18',addressdetails:'1','accept-language':'pt-BR'});
    try{
      const response=await fetch(REVERSE_URL+'?'+params.toString(),{headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Geocodificação reversa indisponível ('+response.status+')');
      const data=await response.json();
      const address=data?.address||{};
      const street=extractPatrolStreetName(data).trim();
      const neighborhood=String(address.suburb||address.neighbourhood||address.city_district||address.borough||'').trim();
      if(!street){candidateStreet='';candidateNeighborhood='';candidateCount=0;return snapshot;}
      if(normalizePatrolStreetName(street)===normalizePatrolStreetName(candidateStreet)){
        candidateCount++;
        if(neighborhood)candidateNeighborhood=neighborhood;
      }else{
        candidateStreet=street;candidateNeighborhood=neighborhood;candidateCount=1;
      }
      // Exige duas verificações consecutivas (intervalo de 5 s) para confirmar permanência na via.
      if(candidateCount>=2)publish({street:candidateStreet,neighborhood:candidateNeighborhood});
    }catch(error){console.warn('Não foi possível identificar a rua atual:',error)}
    return snapshot;
  })();
  try{return await pending}finally{pending=null}
}
export function getPatrolStreetSnapshot(){return {...snapshot}}
export async function refreshPatrolStreet(){
  const current=getPatrolLocationSnapshot();if(current.position)lastPosition=current.position;
  if(!lastPosition){await startPatrolLocation();const first=await waitForFirstPosition();if(first)lastPosition=first}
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
  if(leases===0){if(timer)clearInterval(timer);timer=null;unsubscribe();unsubscribe=()=>{};candidateStreet='';candidateNeighborhood='';candidateCount=0;lastRequestAt=0;}
}