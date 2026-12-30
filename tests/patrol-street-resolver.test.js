import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
test('resolvedor compartilhado usa localização e renova a cada 30 segundos',()=>{
 assert.match(resolver,/subscribePatrolLocation/);
 assert.match(resolver,/startPatrolLocation/);
 assert.match(resolver,/REFRESH_INTERVAL_MS=30000/);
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
test('versão incrementada',()=>assert.match(pkg,/"version": "2\.54\.50"/));

test('deploy Supabase aplica migration da coluna bairro',()=>assert.match(deployWorkflow,/20261229210000_patrol_road_neighborhood\.sql/));
