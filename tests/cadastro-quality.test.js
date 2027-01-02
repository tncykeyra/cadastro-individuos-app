import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateCadastroQuality,filterCadastroQuality,fetchCadastroQualitySources,duplicateReviewPairKey,markDuplicatePairNotDuplicate,loadDismissedDuplicatePairs} from '../src/react/cadastro-quality.js';
test('calcula indicadores de qualidade sem modificar registros',()=>{
 const people=[{id:'p1',full_name:'Ana',cpf_digits:'123',address_primary:'Rua A',photo_path:'drive/a',updated_at:'2026-12-01'},{id:'p2',full_name:'',cpf_digits:'',address_primary:'',updated_at:'2024-01-01'}];
 const vehicles=[{id:'v1',plate:'ABC1234',make:'Fiat',address:'Rua B',updated_at:'2026-11-01'}];
 const before=JSON.stringify([people,vehicles]);const result=calculateCadastroQuality(people,vehicles,Date.parse('2026-12-31'));
 assert.equal(result.total,3);assert.equal(result.counts.noPhoto,2);assert.equal(result.counts.noAddress,1);assert.equal(result.counts.missingEssential,1);assert.equal(result.counts.stale,1);assert.equal(JSON.stringify([people,vehicles]),before);
});
test('identifica duplicidade provável e filtra pendência',()=>{
 const people=[{id:'a',full_name:'José Silva',cpf_digits:'123.456'},{id:'b',full_name:'Jose Silva',cpf_digits:'123456'}];
 const result=calculateCadastroQuality(people,[]);
 assert.equal(result.counts.duplicates,2);assert.equal(filterCadastroQuality(result,'duplicates').length,2);assert.equal(filterCadastroQuality(result,'noAddress').length,2);
});
test('estado sem registros retorna contadores vazios',()=>{
 const result=calculateCadastroQuality([],[]);
 assert.equal(result.total,0);assert.equal(result.complete,false);assert.deepEqual(result.counts,{noPhoto:0,noAddress:0,missingEssential:0,duplicates:0,stale:0});
});

test('consulta qualidade em páginas completas acima do limite padrão do PostgREST', async()=>{
 const {fetchCadastroQualityRows}=await import('../src/react/cadastro-quality.js');
 const all=Array.from({length:3512},(_,i)=>({id:String(i+1),full_name:'Pessoa '+i}));
 const ranges=[];
 const client={from(entity){assert.equal(entity,'people');return {select(){return this},is(){return this},eq(){return this},order(){return this},range(from,to){ranges.push([from,to]);const data=all.slice(from,to+1);return Promise.resolve({data,error:null})}}}};
 const result=await fetchCadastroQualityRows(client,'people','city-1',{pageSize:750,maxRows:50000});
 assert.equal(result.rows.length,3512);
 assert.equal(result.truncated,false);
 assert.deepEqual(ranges,[[0,749],[750,1499],[1500,2249],[2250,2999],[3000,3749]]);
});
test('limite de segurança é sinalizado sem ocultar que há mais registros',async()=>{
 const {fetchCadastroQualityRows}=await import('../src/react/cadastro-quality.js');
 const client={from(){return {select(){return this},is(){return this},eq(){return this},order(){return this},range(from,to){return Promise.resolve({data:Array.from({length:to-from+1},(_,i)=>({id:String(from+i)})),error:null})}}}};
 const result=await fetchCadastroQualityRows(client,'vehicles','city-1',{pageSize:10,maxRows:20});
 assert.equal(result.rows.length,20);assert.equal(result.truncated,true);
});

test('consulta usa somente colunas existentes no schema real e pagina 3.512 indivíduos',async()=>{
 const people=Array.from({length:3512},(_,i)=>({id:String(i+1),full_name:'Pessoa '+i,cpf_digits:'',rg:'',address_primary:'',photo_path:null,created_at:'2026-01-01',updated_at:'2026-01-01'}));
 const ranges=[];
 const client={from(entity){return {select(columns){if(entity==='people')assert.equal(columns,'id,full_name,cpf_digits,rg,address_primary,photo_path,created_at,updated_at');else assert.equal(columns,'id,plate,make,model,photo_path,created_at,updated_at');return this},is(column,value){assert.equal(column,'archived_at');assert.equal(value,null);return this},eq(column,value){assert.equal(column,'city_id');assert.equal(value,'city-lencois');return this},order(column){assert.equal(column,'id');return this},range(from,to){if(entity==='vehicles')return Promise.resolve({data:[],error:null});ranges.push([from,to]);return Promise.resolve({data:people.slice(from,to+1),error:null})}}}};
 const result=await fetchCadastroQualitySources(client,'city-lencois',{pageSize:750,maxRows:50000});
 assert.equal(result.people.rows.length,3512);assert.equal(result.partial,false);
 assert.deepEqual(ranges,[[0,749],[750,1499],[1500,2249],[2250,2999],[3000,3749]]);
});
test('falha isolada na fonte veículos não derruba indivíduos',async()=>{
 let vehicleAttempts=0;
 const client={from(entity){return {select(columns){if(entity==='vehicles'){vehicleAttempts++;assert.equal(columns,'id,plate,make,model,photo_path,created_at,updated_at');assert.equal(columns.includes('address'),false)}return this},is(){return this},eq(){return this},order(){return this},range(){if(entity==='vehicles')return Promise.reject(Object.assign(new Error('simulated source error'),{code:'42703'}));return Promise.resolve({data:[{id:'p1',full_name:'Pessoa',cpf_digits:'',rg:'',address_primary:'Rua',photo_path:null}],error:null})}}}};
 const result=await fetchCadastroQualitySources(client,'city-1',{pageSize:750,maxRows:50000});
 assert.equal(result.people.rows.length,1);assert.equal(result.vehicles.rows.length,0);assert.equal(result.partial,true);
 assert.equal(result.errors[0].source,'vehicles');assert.equal(result.errors[0].code,'42703');assert.equal(vehicleAttempts,1);
});
test('retry recupera fonte após falha transitória sem perder a fonte saudável',async()=>{
 let attempts=0;
 const client={from(entity){return {select(){return this},is(){return this},eq(){return this},order(){return this},range(){if(entity==='vehicles'&&attempts++===0)return Promise.reject(Object.assign(new Error('temporary'),{code:'57014'}));return Promise.resolve({data:[{id:entity+'-1',full_name:'Pessoa',plate:'ABC1234',make:'Fiat',model:'Uno',photo_path:null}],error:null})}}}};
 const first=await fetchCadastroQualitySources(client,'city-1',{pageSize:750,maxRows:50000});
 assert.equal(first.partial,true);assert.equal(first.people.rows.length,1);
 const second=await fetchCadastroQualitySources(client,'city-1',{pageSize:750,maxRows:50000});
 assert.equal(second.partial,false);assert.equal(second.vehicles.rows.length,1);
});

test('decisão não é duplicado persiste após recarregar e não depende da ordem do par',()=>{
 const values=new Map();
 const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
 const previousStorage=globalThis.localStorage;
 globalThis.localStorage=storage;
 const a={id:'person-a',__kind:'people',full_name:'Ana',cpf_digits:'12345678901'};
 const b={id:'person-b',__kind:'people',full_name:'Ana Maria',cpf_digits:'12345678901'};
 const otherA={id:'person-c',__kind:'people',full_name:'Bruna',cpf_digits:'99999999999'};
 const otherB={id:'person-d',__kind:'people',full_name:'Bruna Silva',cpf_digits:'99999999999'};
 const key=markDuplicatePairNotDuplicate(a,b,storage);
 assert.equal(loadDismissedDuplicatePairs(storage).has(key),true);
 const reloaded=loadDismissedDuplicatePairs(storage);
 assert.equal(reloaded.has(duplicateReviewPairKey(b,a)),true);
 const result=calculateCadastroQuality([a,b,otherA,otherB],[]);
 assert.equal(result.duplicatePairs.length,1);
 assert.equal(result.duplicatePairs[0].left.id,'person-c');
 assert.equal(result.duplicatePairs[0].right.id,'person-d');
 assert.equal(result.counts.duplicates,2);
 if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;
});
test('chave estável usa CPF/placa normalizados quando não há ID',()=>{
 const person1={__kind:'people',cpf_digits:'123.456.789-00'};
 const person2={__kind:'people',cpf_digits:'12345678900'};
 const vehicle1={__kind:'vehicles',plate:'ABC-1D23'};
 const vehicle2={__kind:'vehicles',plate:'abc1d23'};
 assert.equal(duplicateReviewPairKey(person1,vehicle1),duplicateReviewPairKey(vehicle1,person1));
 assert.equal(duplicateReviewPairKey(person1,person2),duplicateReviewPairKey(person2,person1));
});

test('auditoria não derruba a inicialização quando o WebView bloqueia localStorage',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try {
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('SecurityError: storage access denied')}});
  const result=calculateCadastroQuality([{id:'safe',full_name:'Pessoa',cpf_digits:'123'}],[]);
  assert.equal(result.total,1);
  assert.equal(result.counts.duplicates,0);
  assert.deepEqual([...loadDismissedDuplicatePairs()],[]);
 } finally {
  if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);
  else delete globalThis.localStorage;
 }
});
