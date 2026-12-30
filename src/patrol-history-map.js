export function mountPatrolHistoryMap(root,entries){
 root.style.minHeight='0';const points=Array.isArray(entries)?entries:[];
 if(!points.length){root.textContent='Este turno não possui pontos registrados.';return ()=>{}}
 const list=document.createElement('ol');list.className='patrol-history-route-text';
 for(const point of points){const item=document.createElement('li'),time=document.createElement('time'),details=document.createElement('span');time.textContent=point.recorded_at?new Date(point.recorded_at).toLocaleTimeString('pt-BR'):'—';details.textContent=[point.street||'Via não identificada',point.neighborhood,point.reference?'Referência: '+point.reference:''].filter(Boolean).join(' — ');item.append(time,details);list.append(item)}
 const note=document.createElement('p');note.className='patrol-history-map-note';note.textContent='Trajeto reaberto pela sequência de vias e referências textuais. O histórico não armazena coordenadas nem desenha uma linha geográfica.';root.replaceChildren(note,list);return ()=>root.replaceChildren();
}
