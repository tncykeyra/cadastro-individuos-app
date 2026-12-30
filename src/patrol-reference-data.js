export async function loadPatrolRoadEntries(client,sessionId){
 return client.from('patrol_road_entries').select('id,session_id,user_id,city_id,street,neighborhood,reference,recorded_at').eq('session_id',sessionId).order('recorded_at',{ascending:true}).limit(1500);
}
export async function savePatrolReference(client,{entryId,userId,cityId,reference}){
 const payload={reference:String(reference||'').trim().slice(0,300)||null};
 return client.from('patrol_road_entries').update(payload).eq('id',entryId).eq('user_id',userId).eq('city_id',cityId).select('id,session_id,user_id,city_id,street,neighborhood,reference,recorded_at').single();
}
export function buildPatrolHistoryMapPoints(entries){
 return (entries||[]).map(entry=>({street:String(entry.street||'Via não identificada'),neighborhood:String(entry.neighborhood||''),reference:String(entry.reference||'').trim(),recordedAt:entry.recorded_at}));
}
