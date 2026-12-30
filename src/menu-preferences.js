const toUniqueValidIds=(value,validIds)=>{
  if(!Array.isArray(value))return [];
  const valid=validIds instanceof Set?validIds:new Set(validIds||[]);
  return [...new Set(value.filter(id=>typeof id==='string'&&valid.has(id)))];
};

export function readMenuPreference(storage,key,validIds,fallback=[]){
  try{
    const raw=storage.getItem(key);
    if(raw===null)return toUniqueValidIds(fallback,validIds);
    const parsed=JSON.parse(raw);
    if(!Array.isArray(parsed))return toUniqueValidIds(fallback,validIds);
    return toUniqueValidIds(parsed,validIds);
  }catch{
    return toUniqueValidIds(fallback,validIds);
  }
}

export function saveMenuPreferences(storage,{sideKey,bottomKey,side,bottom,validIds,maxBottomItems=6}){
  const valid=validIds instanceof Set?validIds:new Set(validIds||[]);
  const nextSide=toUniqueValidIds(side,valid);
  const nextBottom=toUniqueValidIds(bottom,valid);
  if(nextSide.length!==side.length||nextBottom.length!==bottom.length){
    throw new Error('Há um serviço inválido ou indisponível na seleção. Atualize a lista e tente novamente.');
  }
  if(!nextSide.length)throw new Error('Mantenha pelo menos um serviço no menu lateral.');
  if(!nextBottom.length)throw new Error('Mantenha pelo menos um atalho no menu do rodapé.');
  if(nextBottom.length>maxBottomItems)throw new Error('O menu do rodapé comporta no máximo '+maxBottomItems+' atalhos. Remova um serviço antes de adicionar outro.');

  const previousSide=storage.getItem(sideKey),previousBottom=storage.getItem(bottomKey);
  try{
    storage.setItem(sideKey,JSON.stringify(nextSide));
    storage.setItem(bottomKey,JSON.stringify(nextBottom));
    const storedSide=JSON.parse(storage.getItem(sideKey)||'null');
    const storedBottom=JSON.parse(storage.getItem(bottomKey)||'null');
    if(JSON.stringify(storedSide)!==JSON.stringify(nextSide)||JSON.stringify(storedBottom)!==JSON.stringify(nextBottom)){
      throw new Error('O dispositivo não confirmou a gravação das preferências.');
    }
  }catch(error){
    try{if(previousSide===null)storage.removeItem(sideKey);else storage.setItem(sideKey,previousSide)}catch{}
    try{if(previousBottom===null)storage.removeItem(bottomKey);else storage.setItem(bottomKey,previousBottom)}catch{}
    if(error instanceof Error&&error.message)throw error;
    throw new Error('Não foi possível salvar as preferências neste dispositivo.');
  }
  return{side:nextSide,bottom:nextBottom};
}
