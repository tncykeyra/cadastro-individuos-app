const normalizeStreet=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\\s+/g,' ').trim();

export function distanceBetweenPositionsMeters(a,b){
  if(!a||!b)return 0;
  const latA=Number(a.lat),lngA=Number(a.lng),latB=Number(b.lat),lngB=Number(b.lng);
  if(![latA,lngA,latB,lngB].every(Number.isFinite))return 0;
  const rad=value=>value*Math.PI/180;
  const dLat=rad(latB-latA),dLng=rad(lngB-lngA);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(latA))*Math.cos(rad(latB))*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}

export function isStreetChangeConfirmed(currentStreet,nextStreet,origin,position,observations=1,minDistanceMeters=35){
  const next=String(nextStreet||'').trim();
  if(!next)return false;
  if(!String(currentStreet||'').trim()||normalizeStreet(currentStreet)===normalizeStreet(next))return true;
  return Boolean(origin&&position&&observations>=2&&distanceBetweenPositionsMeters(origin,position)>=minDistanceMeters);
}
