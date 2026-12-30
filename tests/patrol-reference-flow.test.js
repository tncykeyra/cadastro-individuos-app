import test from 'node:test';
import assert from 'node:assert/strict';
import {savePatrolReference,loadPatrolRoadEntries,buildPatrolHistoryMapPoints} from '../src/patrol-reference-data.js';

function fakeClient(seed){
 const rows=seed.map(row=>({...row}));
 return {
  rows,
  from(table){
   assert.equal(table,'patrol_road_entries');
   let payload=null;
   const filters={};
   const query={
    select(){return query},
    update(value){payload=value;return query},
    eq(key,value){filters[key]=value;return query},
    order(){return query},
    limit(){return Promise.resolve({data:rows.filter(row=>!filters.session_id||row.session_id===filters.session_id),error:null})},
    single(){
     const row=rows.find(item=>item.id===filters.id&&item.user_id===filters.user_id&&item.city_id===filters.city_id);
     if(!row)return Promise.resolve({data:null,error:new Error('not found')});
     Object.assign(row,payload);
     return Promise.resolve({data:row,error:null});
    }
   };
   return query;
  }
 };
}
test('anotar, salvar, consultar, reabrir no mapa e editar referência',async()=>{
 const client=fakeClient([{id:'e1',session_id:'s1',user_id:'u1',city_id:'c1',street:'Rua A',latitude:-22.31,longitude:-48.88,reference:null,reference_latitude:null,reference_longitude:null,recorded_at:'2026-12-30T10:00:00Z'}]);
 const saved=await savePatrolReference(client,{entryId:'e1',userId:'u1',cityId:'c1',reference:'Praça Central',position:{lat:-22.32,lng:-48.89}});
 assert.equal(saved.data.reference,'Praça Central');
 assert.equal(saved.data.reference_source,'manual');
 const listed=await loadPatrolRoadEntries(client,'s1');
 assert.equal(listed.data[0].reference,'Praça Central');
 const map=buildPatrolHistoryMapPoints(listed.data);
 assert.equal(map.length,1);
 assert.equal(map[0].reference,'Praça Central');
 assert.equal(map[0].referenceLat,-22.32);
 const edited=await savePatrolReference(client,{entryId:'e1',userId:'u1',cityId:'c1',reference:'Fórum Municipal',position:{lat:-22.33,lng:-48.90},previous:listed.data[0]});
 assert.equal(edited.data.reference,'Fórum Municipal');
 assert.equal(buildPatrolHistoryMapPoints([edited.data])[0].reference,'Fórum Municipal');
});
test('registro antigo sem referência nem coordenadas permanece legível e não cria marcador inválido',()=>{
 const old={id:'old',street:'Rua Antiga',reference:null,latitude:null,longitude:null,reference_latitude:null,reference_longitude:null};
 assert.deepEqual(buildPatrolHistoryMapPoints([old]),[]);
});
test('coordenadas inválidas são excluídas do mapa e referências vazias limpam coordenadas',async()=>{
 const client=fakeClient([{id:'e2',session_id:'s2',user_id:'u1',city_id:'c1',latitude:0,longitude:0,reference:'X',reference_latitude:1,reference_longitude:1}]);
 const result=await savePatrolReference(client,{entryId:'e2',userId:'u1',cityId:'c1',reference:'',position:null});
 assert.equal(result.data.reference,null);
 assert.equal(result.data.reference_latitude,null);
 assert.deepEqual(buildPatrolHistoryMapPoints([{latitude:100,longitude:0}]),[]);
});
