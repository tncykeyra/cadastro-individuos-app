import test from 'node:test';
import assert from 'node:assert/strict';
import {savePatrolReference,loadPatrolRoadEntries,buildPatrolHistoryMapPoints} from '../src/patrol-reference-data.js';

function fakeClient(seed){
 const rows=[...seed];let last=null;
 const client={rows,from(table){assert.equal(table,'patrol_road_entries');return {
  select(columns){if(last?.op!=='update')last={op:'select',columns};return this},
  update(payload){last={op:'update',payload};return this},
  eq(key,value){last[key]=value;return this},
  order(){return this},limit(){return Promise.resolve({data:rows,error:null})},
  single(){const row=rows.find(r=>r.id===last.id&&r.user_id===last.user_id&&r.city_id===last.city_id);if(!row)return Promise.resolve({data:null,error:new Error('not found')});Object.assign(row,last.payload);return Promise.resolve({data:row,error:null})}
 }} }};
 return client;
}
test('anotar, salvar, consultar, reabrir no mapa e editar referência',async()=>{
 const client=fakeClient([{id:'e1',user_id:'u1',city_id:'c1',street:'Rua A',latitude:-22.31,longitude:-48.88,reference:null,reference_latitude:null,reference_longitude:null,recorded_at:'2026-12-30T10:00:00Z'}]);
 const saved=await savePatrolReference(client,{entryId:'e1',userId:'u1',cityId:'c1',reference:'Praça Central',position:{lat:-22.32,lng:-48.89}});
 assert.equal(saved.data.reference,'Praça Central');assert.equal(saved.data.reference_source,'manual');
 const listed=await loadPatrolRoadEntries(client,'s1');assert.equal(listed.data[0].reference,'Praça Central');
 const map=buildPatrolHistoryMapPoints(listed.data);assert.equal(map.length,1);assert.equal(map[0].reference,'Praça Central');assert.equal(map[0].referenceLat,-22.32);
 const edited=await savePatrolReference(client,{entryId:'e1',userId:'u1',cityId:'c1',reference:'Fórum Municipal',position:{lat:-22.33,lng:-48.90},previous:listed.data[0]});
 assert.equal(edited.data.reference,'Fórum Municipal');assert.equal(buildPatrolHistoryMapPoints([edited.data])[0].reference,'Fórum Municipal');
});
test('registro antigo sem referência nem coordenadas permanece legível e não cria marcador inválido',()=>{
 const old={id:'old',street:'Rua Antiga',reference:null,latitude:null,longitude:null,reference_latitude:null,reference_longitude:null};
 const map=buildPatrolHistoryMapPoints([old]);assert.deepEqual(map,[]);
});
test('coordenadas inválidas são excluídas do mapa e referências vazias limpam coordenadas',async()=>{
 const client=fakeClient([{id:'e2',user_id:'u1',city_id:'c1',latitude:0,longitude:0,reference:'X',reference_latitude:1,reference_longitude:1}]);
 const result=await savePatrolReference(client,{entryId:'e2',userId:'u1',cityId:'c1',reference:'',position:null});
 assert.equal(result.data.reference,null);assert.equal(result.data.reference_latitude,null);
 assert.deepEqual(buildPatrolHistoryMapPoints([{latitude:100,longitude:0}]),[]);
});
