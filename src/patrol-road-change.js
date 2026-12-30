export function normalizePatrolStreetName(value){
  return String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
}
export function hasPatrolStreetChanged(previousStreet,nextStreet){
  const next=normalizePatrolStreetName(nextStreet);
  return Boolean(next&&next!==normalizePatrolStreetName(previousStreet));
}
export function extractPatrolStreetName(reverseGeocodeResult){
  const address=reverseGeocodeResult?.address||{};
  return String(address.road||address.pedestrian||address.residential||address.footway||address.path||address.cycleway||'').trim();
}
export function distanceBetweenPatrolPositions(a,b){
  if(!a||!b)return 0;
  const latA=Number(a.lat),lngA=Number(a.lng),latB=Number(b.lat),lngB=Number(b.lng);
  if(![latA,lngA,latB,lngB].every(Number.isFinite))return 0;
  const rad=value=>value*Math.PI/180,dLat=rad(latB-latA),dLng=rad(lngB-lngA);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(latA))*Math.cos(rad(latB))*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}

export function isPlausiblePatrolPosition(previous,next,{maxSpeedMetersPerSecond=55,maxAccuracyMeters=50}={}){
  if(!next)return false;
  const lat=Number(next.lat),lng=Number(next.lng),timestamp=Number(next.timestamp),accuracy=Number(next.accuracy);
  if(!Number.isFinite(lat)||lat < -90||lat > 90||!Number.isFinite(lng)||lng < -180||lng > 180)return false;
  if(!Number.isFinite(timestamp)||timestamp<=0||!Number.isFinite(accuracy)||accuracy<0||accuracy>maxAccuracyMeters)return false;
  if(!previous)return true;
  const previousTimestamp=Number(previous.timestamp),previousAccuracy=Number(previous.accuracy);
  if(!Number.isFinite(previousTimestamp)||timestamp<=previousTimestamp)return false;
  const elapsedSeconds=(timestamp-previousTimestamp)/1000;
  const distance=distanceBetweenPatrolPositions(previous,next);
  const uncertainty=Math.max(0,Number.isFinite(previousAccuracy)?previousAccuracy:0)+accuracy;
  return distance<=maxSpeedMetersPerSecond*elapsedSeconds+uncertainty;
}
