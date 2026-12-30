import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { matchPatrolRoad,isStreetChangeConfirmed,distanceBetweenPositionsMeters } from '../src/patrol-road-change.js';

const [history,resolver,location,map,migration,pkg,deployWorkflow]=await Promise.all([
 readFile(new URL('../src/patrol-history.js',import.meta.url),'utf8'),
 readFile(new URL('../src/patrol-street-resolver.js',import.meta.url),'utf8'),
 readFile(new URL('../src/patrol-location.js',import.meta.url),'utf8'),
 readFile(new URL('../src/master-live-patrol-map.js',import.meta.url),'utf8'),
 readFile(new URL('../supabase/migrations/20261229210000_patrol_road_neighborhood.sql',import.meta.url),'utf8'),
 readFile(new URL('../package.json',import.meta.url),'utf8'),
 readFile(new URL('../.github/workflows/deploy-supabase-migrations.yml',import.meta.url),'utf8')
]);
const origin={lat:-22.800000,lng:-48.900000};
const point=(east,north)=>({lat:origin.lat+north/111320,lng:origin.lng+east/(111320*Math.cos(origin.lat*Math.PI/180)),accuracy:5,speed:5});
const roads=[
 {type:'way',tags:{name:'Avenida 25 de Janeiro',highway:'primary'},geometry:[point(-120,0),point(120,0)]},
 {type:'way',tags:{name:'Paz Salúcio Rodrigues Machado',highway:'residential'},geometry:[point(0,-120),point(0,120)]},
 {type:'way',tags:{name:'Rua Paralela',highway:'residential'},geometry:[point(-120,18),point(120,18)]},
 {type:'way',tags:{name:'Rua Nova',highway:'residential'},geometry:[point(0,0),point(0,120)]}
];

test('INICIAR usa o resolvedor compartilhado e só grava via validada pelo mapa',()=>{
 assert.match(history,/startPatrolStreetResolver\(\)/);
 assert.match(history,/await refreshPatrolStreet\(\)/);
 assert.match(history,/if\(!address\.verified\)return/);
});
test('verificação local da via ocorre a cada segundo e consulta segmentos OSM',()=>{
 assert.match(resolver,/REFRESH_INTERVAL_MS=1000/);
 assert.match(resolver,/overpass-api\.de\/api\/interpreter/);
 assert.match(resolver,/out tags geom/);
 assert.doesNotMatch(resolver,/nominatim\.openstreetmap\.org\/reverse/);
});
test('precisão, rumo e velocidade do GPS são preservados para o mapa de segmentos',()=>{
 assert.match(location,/heading:Number\.isFinite/);
 assert.match(location,/speed:Number\.isFinite/);
});
test('histórico persiste rua, bairro e horário, sem coordenadas',()=>{
 assert.match(history,/neighborhood:neighborhood\.slice/);
 assert.match(history,/recorded_at:new Date\(\)\.toISOString\(\)/);
 assert.doesNotMatch(history,/latitude|longitude/);
 assert.match(migration,/add column if not exists neighborhood/i);
});
test('pausa e finalização liberam o resolvedor compartilhado',()=>assert.match(history,/stopPatrolStreetResolver\(\)/));
test('versão incrementada para 2.54.53',()=>assert.ok(pkg.includes('"version": "2.54.53"')));
test('deploy Supabase mantém migration da coluna bairro',()=>assert.match(deployWorkflow,/20261229210000_patrol_road_neighborhood\.sql/));

test('posição na Avenida 25 de Janeiro não pode ser atribuída à transversal Paz Salúcio Rodrigues Machado',()=>{
 const position=point(35,2);position.heading=90;
 const match=matchPatrolRoad(position,[point(20,2)],roads,'');
 assert.equal(match?.street,'Avenida 25 de Janeiro');
 assert.notEqual(match?.street,'Paz Salúcio Rodrigues Machado');
});
test('cruzamento não desvia a identificação para a rua transversal quando o deslocamento segue pela avenida',()=>{
 const position=point(0,1);position.heading=90;
 const match=matchPatrolRoad(position,[point(-12,1),point(-5,1)],roads,'Avenida 25 de Janeiro');
 assert.equal(match?.street,'Avenida 25 de Janeiro');
});
test('via paralela próxima não vence a avenida quando a posição e a continuidade favorecem a via atual',()=>{
 const position=point(40,7);position.heading=90;
 const match=matchPatrolRoad(position,[point(25,6),point(33,7)],roads,'Avenida 25 de Janeiro');
 assert.equal(match?.street,'Avenida 25 de Janeiro');
});
test('mudança real da avenida para a paralela é detectada quando o eixo da nova via passa a ser claramente mais próximo',()=>{\n const position=point(40,16);position.heading=90;\n const match=matchPatrolRoad(position,[point(25,16),point(33,16)],roads,'Avenida 25 de Janeiro');\n assert.equal(match?.street,'Rua Paralela');\n});\ntest('deslocamento ao longo da avenida mantém o mesmo nome sem produzir alternância',()=>{
 const positions=[point(0,2),point(12,2),point(25,2),point(40,2)];
 let current='';
 for(const position of positions){position.heading=90;const match=matchPatrolRoad(position,positions,roads,current);if(match&&!match.ambiguous)current=match.street}
 assert.equal(current,'Avenida 25 de Janeiro');
});
test('mudança efetiva para outra rua é confirmada após observações e deslocamento curto consistente',()=>{
 const originPosition=point(60,2),newPosition=point(60,14);
 const changedRoads=[{tags:{name:'Rua Nova',highway:'residential'},geometry:[point(60,-100),point(60,120)]}];
 const first=point(60,2);first.heading=0;
 const second=point(60,14);second.heading=0;
 const match=matchPatrolRoad(second,[first],changedRoads,'Avenida 25 de Janeiro');
 assert.equal(match?.street,'Rua Nova');
 assert.equal(isStreetChangeConfirmed('Avenida 25 de Janeiro',match.street,originPosition,newPosition,2,10),true);
});
test('ruas paralelas com distância indistinguível sem rumo são tratadas como ambíguas',()=>{
 const closeRoads=[{tags:{name:'Avenida 25 de Janeiro',highway:'primary'},geometry:[point(-100,0),point(100,0)]},{tags:{name:'Rua Paralela',highway:'residential'},geometry:[point(-100,14),point(100,14)]}];
 const position=point(0,7);position.speed=0;position.heading=-1;
 const match=matchPatrolRoad(position,[],closeRoads,'');
 assert.equal(match?.ambiguous,true);
});
test('GPS impreciso não confirma uma rua por aproximação',()=>{
 const position=point(30,2);position.accuracy=55;position.heading=90;
 assert.equal(matchPatrolRoad(position,[],roads,''),null);
});
test('permanecer na mesma rua não é tratado como mudança',()=>{
 assert.equal(isStreetChangeConfirmed('Avenida 25 de Janeiro','AVENIDA 25 DE JANEIRO',null,null,1,10),true);
 assert.equal(isStreetChangeConfirmed('Avenida 25 de Janeiro','Rua Nova',null,point(0,10),3,10),false);
});
test('histórico não registra duas vezes a mesma rua e exige snapshot validado',()=>{
 assert.match(history,/if\(!address\.verified\)return/);
 assert.match(history,/if\(lastRecordedStreet===normalized\)return/);
});
