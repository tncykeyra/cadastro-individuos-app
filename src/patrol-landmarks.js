import { distanceBetweenPatrolPositions } from './patrol-road-change.js';

const OVERPASS_URL='https://overpass-api.de/api/interpreter';
const MAX_DISTANCE_METERS=180;
const ALLOWED_AMENITIES=new Set(['police','hospital','fire_station','school','university','library','community_centre','townhall','courthouse','post_office','place_of_worship']);
const PRIORITY={police:1,courthouse:2,fire_station:3,hospital:4,townhall:5,school:6,university:7,library:8,post_office:9,community_centre:10,place_of_worship:11};

function centerOf(element){
  if(Number.isFinite(Number(element.lat))&&Number.isFinite(Number(element.lon)))return {lat:Number(element.lat),lng:Number(element.lon)};
  const lat=Number(element.center?.lat),lng=Number(element.center?.lon);
  return Number.isFinite(lat)&&Number.isFinite(lng)?{lat,lng}:null;
}
function labelOf(tags){
  const name=String(tags?.name||tags?.['name:pt']||'').trim();
  if(!name)return '';
  const amenity=String(tags.amenity||'');
  if(!ALLOWED_AMENITIES.has(amenity))return '';
  const type=amenity==='police'?'Delegacia de polícia':amenity==='hospital'?'Hospital':amenity==='fire_station'?'Corpo de Bombeiros':amenity==='school'?'Escola':amenity==='university'?'Universidade':amenity==='library'?'Biblioteca':amenity==='courthouse'?'Fórum':amenity==='townhall'?'Prefeitura':amenity==='post_office'?'Agência dos Correios':amenity==='community_centre'?'Centro comunitário':amenity==='place_of_worship'?'Templo religioso':'';
  return type?type+' '+name:name;
}
export async function findNearbyPatrolLandmark(position,{signal}={}){
  const lat=Number(position?.lat),lng=Number(position?.lng);
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
  const query='[out:json][timeout:8];(nwr(around:'+MAX_DISTANCE_METERS+','+lat+','+lng+')["name"]["amenity"~"^(police|hospital|fire_station|school|university|library|community_centre|townhall|courthouse|post_office|place_of_worship)$"];);out center tags;';
  const response=await fetch(OVERPASS_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8',Accept:'application/json'},body:'data='+encodeURIComponent(query),signal});
  if(!response.ok)throw new Error('Consulta de pontos de referência indisponível ('+response.status+').');
  const data=await response.json();
  const candidates=(Array.isArray(data.elements)?data.elements:[]).flatMap(element=>{
    const point=centerOf(element),name=labelOf(element.tags||{});
    if(!point||!name)return [];
    const distance=distanceBetweenPatrolPositions({lat,lng},point);
    if(!Number.isFinite(distance)||distance>MAX_DISTANCE_METERS)return [];
    return [{name,lat:point.lat,lng:point.lng,distance,priority:PRIORITY[element.tags?.amenity]||99}];
  });
  candidates.sort((a,b)=>a.distance-b.distance||a.priority-b.priority);
  return candidates[0]||null;
}
export function samePatrolLandmark(a,b){
  const normalize=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
  return normalize(a?.name)===normalize(b?.name);
}
