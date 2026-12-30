import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isStreetChangeConfirmed, distanceBetweenPositionsMeters } from '../src/patrol-road-change.js';

const [history,resolver,map,migration,pkg,deployWorkflow]=await Promise.all([
 readFile(new URL('../src/patrol-history.js',import.meta.url),'utf8'),
 readFile(new URL('../src/patrol-street-resolver.js',import.meta.url),'utf8'),
 readFile(new URL('../src/master-live-patrol-map.js',import.meta.url),'utf8'),
 readFile(new URL('../supabase/migrations/20261229210000_patrol_road_neighborhood.sql',import.meta.url),'utf8'),
 readFile(new URL('../package.json',import.meta.url),'utf8'),
 readFile(new URL('../.github/workflows/deploy-supabase-migrations.yml',import.meta.url),'utf8')
]);

test('INICIAR resolve e grava a primeira via sem depender da aba Mapa',()=>{
 assert.match(history,/startPatrolStreetResolver\(\)/);
 assert.match(history,/await refreshPatrolStreet\(\)/);
 assert.match(history,/await record\(\)/);
 assert.doesNotMatch(history,/Aguardando o nome da via na aba Mapa/);
});
test('resolvedor compartilhado usa localização e renova a cada um segundo',()=>{
 assert.match(resolver,/subscribePatrolLocation/);
 assert.match(resolver,/startPatrolLocation/);
 assert.match(resolver,/REFRESH_INTERVAL_MS=1000/);
 assert.match(resolver,/reverse\?format=jsonv2/);
});
test('histórico persiste rua, bairro e horário, sem coordenadas',()=>{
 assert.match(history,/neighborhood:neighborhood\.slice/);
 assert.match(history,/recorded_at:new Date\(\)\.toISOString\(\)/);
 assert.doesNotMatch(history,/latitude|longitude/);
 assert.match(migration,/add column if not exists neighborhood/i);
});
test('pausa e finalização liberam o resolvedor compartilhado',()=>{
 assert.match(history,/stopPatrolStreetResolver\(\)/);
});
test('versão incrementada',()=>assert.match(pkg,/"version": "2\\.54\\.52"/));

test('deploy Supabase aplica migration da coluna bairro',()=>assert.match(deployWorkflow,/20261229210000_patrol_road_neighborhood\.sql/));

test('cruzar uma transversal não confirma mudança de rua sem deslocamento pela nova via',()=>{
 assert.match(resolver,/STREET_CHANGE_MIN_DISTANCE_METERS=35/);
 assert.match(resolver,/candidateObservations/);
 assert.match(resolver,/isConfirmedStreetChange/);
 assert.match(resolver,/isStreetChangeConfirmed\(snapshot\.street,address\.street,candidateOrigin,position,candidateObservations,STREET_CHANGE_MIN_DISTANCE_METERS\)/);
});
test('mudança real de via é confirmada após observações e deslocamento na nova rua',()=>{
 assert.match(resolver,/candidateStreet=address\.street/);
 assert.match(resolver,/candidateObservations\+\+/);
 assert.match(resolver,/publish\(\{street:address\.street/);
});

test('transversal próxima não altera a via atual sem deslocamento consistente pela nova rua',()=>{
 const intersection={lat:-22.32,lng:-49.07};
 const nearCrossing={lat:-22.32,lng:-49.0699};
 assert.ok(distanceBetweenPositionsMeters(intersection,nearCrossing)<35);
 assert.equal(isStreetChangeConfirmed('Avenida Brasil','Rua da transversal',intersection,nearCrossing,2,35),false);
 assert.equal(isStreetChangeConfirmed('Avenida Brasil','Rua da transversal',intersection,{lat:-22.32,lng:-49.0695},3,35),true);
});
test('permanecer na mesma rua não é tratado como mudança, mesmo com deslocamento',()=>{
 assert.equal(isStreetChangeConfirmed('Avenida Brasil','AVENIDA BRASIL',null,null,1,35),true);
 assert.equal(isStreetChangeConfirmed('Avenida Brasil','Rua Nova',null,{lat:-22.32,lng:-49.07},3,35),false);
});
