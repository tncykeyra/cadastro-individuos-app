export async function loadPatrolRoadEntries(client,sessionId){
  return client.from('patrol_road_entries')
    .select('id,street,neighborhood,reference,latitude,longitude,reference_latitude,reference_longitude,reference_source,recorded_at')
    .eq('session_id',sessionId).order('recorded_at',{ascending:true}).limit(1500);
}
export async function savePatrolReference(client,{entryId,userId,cityId,reference,position,previous={}}){
  const lat=Number(position?.lat),lng=Number(position?.lng);
  const hasPosition=Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180;
  const previousLat=Number(previous.reference_latitude),previousLng=Number(previous.reference_longitude);
  const hasPrevious=Number.isFinite(previousLat)&&Number.isFinite(previousLng);
  const payload={
    reference:String(reference||'').trim().slice(0,300)||null,
    reference_latitude:reference? (hasPosition?lat:(hasPrevious?previousLat:null)):null,
    reference_longitude:reference? (hasPosition?lng:(hasPrevious?previousLng:null)):null,
    reference_source:reference?'manual':null
  };
  const result=await client.from('patrol_road_entries').update(payload)
    .eq('id',entryId).eq('user_id',userId).eq('city_id',cityId).select('id,reference,reference_latitude,reference_longitude,reference_source').single();
  return result;
}
export function buildPatrolHistoryMapPoints(entries){
  return (entries||[]).map(entry=>({
    lat:entry.latitude===null||entry.latitude===undefined?null:Number(entry.latitude),lng:entry.longitude===null||entry.longitude===undefined?null:Number(entry.longitude),
    reference:String(entry.reference||'').trim(),
    referenceLat:entry.reference_latitude===null||entry.reference_latitude===undefined?null:Number(entry.reference_latitude),referenceLng:entry.reference_longitude===null||entry.reference_longitude===undefined?null:Number(entry.reference_longitude),
    street:String(entry.street||''),recordedAt:entry.recorded_at
  })).filter(point=>Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&point.lat>=-90&&point.lat<=90&&point.lng>=-180&&point.lng<=180);
}
