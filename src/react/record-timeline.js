export function buildRecordTimeline({record={},photos=[],patrols=[]}={}) {
 const events=[];
 const add=(type,date,label,detail='')=>{const time=Date.parse(date||'');if(Number.isFinite(time)&&time>0)events.push({type,date:new Date(time).toISOString(),time,label,detail});};
 add('created',record.created_at,'Cadastro criado');
 if(record.updated_at&&record.updated_at!==record.created_at)add('updated',record.updated_at,'Cadastro atualizado');
 for(const photo of photos||[])add('photo',photo.created_at,'Foto vinculada',photo.is_cover?'Foto de capa':'Foto do cadastro');
 for(const patrol of patrols||[])add('patrol',patrol.created_at||patrol.started_at,'Registro de patrulhamento',patrol.street_name||patrol.street||'');
 return events.sort((a,b)=>b.time-a.time);
}
