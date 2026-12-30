export function normalizePatrolStreetName(value){
  return String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
}

export function distanceBetweenPositionsMeters(a,b){
  if(!a||!b)return 0;
  const latA=Number(a.lat),lngA=Number(a.lng),latB=Number(b.lat),lngB=Number(b.lng);
  if(![latA,lngA,latB,lngB].every(Number.isFinite))return 0;
  const rad=value=>value*Math.PI/180;
  const dLat=rad(latB-latA),dLng=rad(lngB-lngA);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(latA))*Math.cos(rad(latB))*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}

function localPoint(point,origin){
  const latitude=Number(point.lat),longitude=Number(point.lng??point.lon);
  const baseLatitude=Number(origin.lat);
  const scale=Math.cos(baseLatitude*Math.PI/180)*111320;
  return {x:(longitude-Number(origin.lng))*scale,y:(latitude-baseLatitude)*111320};
}
function segmentDistance(point,a,b,origin){
  const p=localPoint(point,origin),start=localPoint(a,origin),end=localPoint(b,origin);
  const dx=end.x-start.x,dy=end.y-start.y,lengthSquared=dx*dx+dy*dy;
  const fraction=lengthSquared?Math.max(0,Math.min(1,((p.x-start.x)*dx+(p.y-start.y)*dy)/lengthSquared)):0;
  const x=start.x+fraction*dx,y=start.y+fraction*dy;
  const bearing=(Math.atan2(dx,dy)*180/Math.PI+360)%360;
  return {distance:Math.hypot(p.x-x,p.y-y),bearing};
}
function angleDifference(a,b){
  const difference=Math.abs(((a-b)%360+360)%360);
  return Math.min(difference,360-difference,Math.abs(180-difference));
}
function movementHeading(position,history){
  if(Number.isFinite(Number(position.heading))&&Number(position.heading)>=0&&Number(position.speed)>=1.2)return Number(position.heading);
  for(let index=history.length-1;index>=0;index--){
    const previous=history[index];
    const distance=distanceBetweenPositionsMeters(previous,position);
    if(distance<5)continue;
    const y=Math.sin((position.lng-previous.lng)*Math.PI/180)*Math.cos(position.lat*Math.PI/180);
    const x=Math.cos(previous.lat*Math.PI/180)*Math.sin(position.lat*Math.PI/180)-Math.sin(previous.lat*Math.PI/180)*Math.cos(position.lat*Math.PI/180)*Math.cos((position.lng-previous.lng)*Math.PI/180);
    return (Math.atan2(y,x)*180/Math.PI+360)%360;
  }
  return null;
}
const roadPenalty=highway=>({
  motorway:0,trunk:0,primary:0,secondary:0,tertiary:0,
  unclassified:1,residential:1,living_street:1,
  service:4,road:3,track:10,cycleway:12,
  pedestrian:18,footway:22,path:24,steps:30
}[highway]??5);

/**
 * Faz correspondência geométrica entre a posição GPS e os segmentos OSM
 * recebidos do Overpass. Não escolhe simplesmente o objeto retornado por
 * uma geocodificação reversa de ponto.
 */
export function matchPatrolRoad(position,history,ways,currentStreet=''){
  if(!position||!Number.isFinite(Number(position.lat))||!Number.isFinite(Number(position.lng)))return null;
  const accuracy=Math.max(0,Number(position.accuracy)||0);
  if(accuracy>40)return null;
  const heading=movementHeading(position,history||[]);
  const maxDistance=Math.min(42,Math.max(13,accuracy*1.55+7));
  const byName=new Map();
  for(const way of ways||[]){
    const tags=way?.tags||{},name=String(tags.name||'').trim(),geometry=way?.geometry||[];
    if(!name||geometry.length<2)continue;
    let nearest=null;
    for(let index=1;index<geometry.length;index++){
      const segment=segmentDistance(position,geometry[index-1],geometry[index],position);
      if(!nearest||segment.distance<nearest.distance)nearest=segment;
    }
    if(!nearest||nearest.distance>maxDistance)continue;
    const difference=heading===null?null:angleDifference(heading,nearest.bearing);
    const moving=Number(position.speed)>=1.2||Boolean(heading!==null);
    const headingPenalty=difference===null||!moving?0:(difference<=28?-2:difference>=70?Math.min(22,(difference-28)*0.42):(difference-28)*0.12);
    const score=nearest.distance+headingPenalty+roadPenalty(tags.highway);
    const candidate={street:name,neighborhood:String(tags['addr:suburb']||tags['is_in:suburb']||tags['addr:district']||''),distanceMeters:nearest.distance,score,headingDifference:difference,highway:tags.highway};
    const key=normalizePatrolStreetName(name),existing=byName.get(key);
    if(!existing||candidate.score<existing.score)byName.set(key,candidate);
  }
  const ranked=[...byName.values()].sort((a,b)=>a.score-b.score);
  if(!ranked.length||ranked[0].distanceMeters>maxDistance)return null;
  const current=ranked.find(item=>normalizePatrolStreetName(item.street)===normalizePatrolStreetName(currentStreet));
  const best=ranked[0],runnerUp=ranked[1];
  if(current&&current.score<=best.score+2.5)return {...current,ambiguous:false,confidence:'continuity'};
  const ambiguous=Boolean(runnerUp&&runnerUp.score-best.score<5);
  if(ambiguous)return {...best,ambiguous:true,confidence:'ambiguous'};
  return {...best,ambiguous:false,confidence:best.distanceMeters<=Math.max(8,accuracy+2)?'high':'medium'};
}

export function isStreetChangeConfirmed(currentStreet,nextStreet,origin,position,observations=1,minDistanceMeters=10){
  const next=String(nextStreet||'').trim();
  if(!next)return false;
  if(!String(currentStreet||'').trim()||normalizePatrolStreetName(currentStreet)===normalizePatrolStreetName(next))return true;
  return Boolean(origin&&position&&observations>=2&&distanceBetweenPositionsMeters(origin,position)>=minDistanceMeters);
}
