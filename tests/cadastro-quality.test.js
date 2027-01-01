import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateCadastroQuality,filterCadastroQuality} from '../src/react/cadastro-quality.js';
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
