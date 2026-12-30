import test from 'node:test';
import assert from 'node:assert/strict';
import { findNearbyPatrolLandmark, samePatrolLandmark } from '../src/patrol-landmarks.js';

const originalFetch=globalThis.fetch;
const point=(lat,lng,tags,type='node')=>({type,lat,lon:lng,tags});
test.afterEach(()=>{globalThis.fetch=originalFetch});

test('seleciona delegacia próxima e retorna posição somente para o marcador do mapa',async()=>{
 globalThis.fetch=async()=>new Response(JSON.stringify({elements:[
  point(-22.3208,-49.0708,{name:'Escola Municipal',amenity:'school'}),
  point(-22.3202,-49.0702,{name:'1º Distrito Policial',amenity:'police'})
 ]}),{status:200,headers:{'Content-Type':'application/json'}});
 const result=await findNearbyPatrolLandmark({lat:-22.32,lng:-49.07});
 assert.equal(result.name,'Delegacia de polícia 1º Distrito Policial');
 assert.ok(Number.isFinite(result.lat)&&Number.isFinite(result.lng));
 assert.ok(result.distance<180);
});

test('não inventa referência quando não há ponto reconhecível próximo',async()=>{
 globalThis.fetch=async()=>new Response(JSON.stringify({elements:[]}),{status:200});
 assert.equal(await findNearbyPatrolLandmark({lat:-22.32,lng:-49.07}),null);
});

test('ignora ponto sem nome e categoria fora da lista reconhecida',async()=>{
 globalThis.fetch=async()=>new Response(JSON.stringify({elements:[
  point(-22.32,-49.07,{amenity:'police'}),
  point(-22.3201,-49.0701,{name:'Loja qualquer',amenity:'restaurant'})
 ]}),{status:200});
 assert.equal(await findNearbyPatrolLandmark({lat:-22.32,lng:-49.07}),null);
});

test('seleciona a referência reconhecida prioritária, mesmo se outra categoria estiver um pouco mais perto',async()=>{
 globalThis.fetch=async()=>new Response(JSON.stringify({elements:[
  point(-22.3201,-49.0701,{name:'Escola A',amenity:'school'}),
  point(-22.3208,-49.0708,{name:'Delegacia B',amenity:'police'})
 ]}),{status:200});
 const result=await findNearbyPatrolLandmark({lat:-22.32,lng:-49.07});
 assert.match(result.name,/Delegacia de polícia/);
});

test('falha de rede é propagada para tratamento pelo resolvedor sem gerar referência',async()=>{
 globalThis.fetch=async()=>{throw new Error('offline')};
 await assert.rejects(()=>findNearbyPatrolLandmark({lat:-22.32,lng:-49.07}),/offline/);
});

test('comparação de referência ignora diferenças de caixa e acentuação',()=>{
 assert.equal(samePatrolLandmark({name:'Delegacia de Polícia Central'},{name:'DELEGACIA DE POLICIA CENTRAL'}),true);
 assert.equal(samePatrolLandmark({name:'Delegacia A'},{name:'Delegacia B'}),false);
});

test('coordenadas do ponto de referência não são adicionadas ao histórico nem à cópia',async()=>{
 const {readFile}=await import('node:fs/promises');
 const history=await readFile(new URL('../src/patrol-history.js',import.meta.url),'utf8');
 assert.match(history,/reference:reference\.slice/);
 assert.match(history,/\[point\.street,point\.neighborhood,point\.reference\?/);
 assert.doesNotMatch(history,/referenceLat|referenceLng|latitude|longitude/);
});
