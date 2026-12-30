import { getPatrolLocationSnapshot, subscribePatrolLocation, startPatrolLocation } from './patrol-location.js';
import { extractPatrolStreetName, normalizePatrolStreetName, distanceBetweenPatrolPositions } from './patrol-road-change.js';
import { findNearbyPatrolLandmark, samePatrolLandmark } from './patrol-landmarks.js';
const STORAGE_KEY='cadastro-current-street-v1';
const REFRESH_INTERVAL_MS=5000,MIN_REQUEST_INTERVAL_MS=5000,LANDMARK_REFRESH_MS=30000;
const REVERSE_URL='https://nominatim.openstreetmap.org/reverse';
let leases=0,timer=null,unsubscribe=()=>{},lastPosition=null,pending=null,lastRequestAt=0,candidateStreet='',candidateNeighborhood='',candidateNeighborhoodCount=0,candidateCount=0;
let lastLandmarkCheckAt=0,landmarkCandidate=null,landmarkCandidateCount=0,landmarkRequest=null;
let snapshot=readSnapshot();
function readSnapshot(){
  try{const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');return value&&typeof value==='object'?{street:String(value.street||''),neighborhood:String(value.neighborhood||''),reference:String(value.reference||''),referenceLat:value.referenceLat!==null&&value.referenceLat!==undefined&&Number.isFinite(Number(value.referenceLat))?Number(value.referenceLat):null,referenceLng:value.referenceLng!==null&&value.referenceLng!==undefined&&Number.isFinite(Number(value.referenceLng))?Number(value.referenceLng):null,updatedAt:Number(value.updatedAt)||0}:{street:'',neighborhood:'',reference:'',referenceLat:null,referenceLng:null,updatedAt:0}}
  catch{return {street:'',neighborhood:'',reference:'',referenceLat:null,referenceLng:null,updatedAt:0}}
}
function publish(value){
  const next={street:String(value.street||'').trim(),neighborhood:String(value.neighborhood||'').trim(),reference:String(value.reference||'').trim(),referenceLat:value.referenceLat!==null&&value.referenceLat!==undefined&&Number.isFinite(Number(value.referenceLat))?Number(value.referenceLat):null,referenceLng:value.referenceLng!==null&&value.referenceLng!==undefined&&Number.isFinite(Number(value.referenceLng))?Number(value.referenceLng):null,updatedAt:Date.now()};
  if(next.street===snapshot.street&&next.neighborhood===snapshot.neighborhood&&next.reference===snapshot.reference&&next.referenceLat===snapshot.referenceLat&&next.referenceLng===snapshot.referenceLng)return;
  snapshot=next;
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot))}catch{}
  window.dispatchEvent(new CustomEvent('cadastro-current-street-change',{detail:{...snapshot}}));
}
async function refreshLandmark(position){
  if(landmarkRequest)return landmarkRequest;
  if(Date.now()-lastLandmarkCheckAt<LANDMARK_REFRESH_MS)return;
  lastLandmarkCheckAt=Date.now();
  landmarkRequest=(async()=>{
    try{
      const found=await findNearbyPatrolLandmark(position);
      if(found&&samePatrolLandmark(found,landmarkCandidate)){landmarkCandidateCount++;}
      else{landmarkCandidate=found;landmarkCandidateCount=found?1:0;}
      if(landmarkCandidateCount>=2&&found){
        const currentReference=snapshot.reference;
        const changed=found.name!==currentReference;
        if(changed||snapshot.referenceLat!==found.lat||snapshot.referenceLng!==found.lng){
          publish({...snapshot,reference:found.name,referenceLat:found.lat,referenceLng:found.lng});
        }
      }
    }catch(error){landmarkCandidate=null;landmarkCandidateCount=0;console.warn('Não foi possível identificar ponto de referência próximo:',error)}
    finally{landmarkRequest=null}
  })();
  return landmarkRequest;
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
  if(snapshot.referenceLat!==null&&snapshot.referenceLng!==null){
    const away=distanceBetweenPatrolPositions(position,{lat:snapshot.referenceLat,lng:snapshot.referenceLng});
    if(away>260+Math.max(0,Number(position.accuracy)||0)){landmarkCandidate=null;landmarkCandidateCount=0;publish({...snapshot,reference:'',referenceLat:null,referenceLng:null})}
  }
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
        if(neighborhood){if(normalizePatrolStreetName(neighborhood)===normalizePatrolStreetName(candidateNeighborhood))candidateNeighborhoodCount++;else{candidateNeighborhood=neighborhood;candidateNeighborhoodCount=1}}else candidateNeighborhoodCount=0;
      }else{
        candidateStreet=street;candidateNeighborhood=neighborhood;candidateNeighborhoodCount=neighborhood?1:0;candidateCount=1;
      }
      if(candidateCount>=2){
        const confirmedNeighborhood=candidateNeighborhoodCount>=2?candidateNeighborhood:(candidateStreet===snapshot.street?snapshot.neighborhood:'');
        publish({street:candidateStreet,neighborhood:confirmedNeighborhood,reference:snapshot.reference,referenceLat:snapshot.referenceLat,referenceLng:snapshot.referenceLng});
        void refreshLandmark(position);
      }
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
  if(leases===0){if(timer)clearInterval(timer);timer=null;unsubscribe();unsubscribe=()=>{};candidateStreet='';candidateNeighborhood='';candidateNeighborhoodCount=0;candidateCount=0;lastRequestAt=0;lastLandmarkCheckAt=0;landmarkCandidate=null;landmarkCandidateCount=0;}
}
