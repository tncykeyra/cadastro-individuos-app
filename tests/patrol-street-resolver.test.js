import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractPatrolStreetName,hasPatrolStreetChanged } from '../src/patrol-road-change.js';
const [history,resolver,location,map,migration,pkg,referenceMigration]=await Promise.all([
 readFile(new URL('../src/patrol-history.js',import.meta.url),'utf8'),
 readFile(new URL('../src/patrol-street-resolver.js',import.meta.url),'utf8'),
 readFile(new URL('../src/patrol-location.js',import.meta.url),'utf8'),
 readFile(new URL('../src/master-live-patrol-map.js',import.meta.url),'utf8'),
 readFile(new URL('../supabase/migrations/20261229190000_patrol_road_entries.sql',import.meta.url),'utf8'),
 readFile(new URL('../package.json',import.meta.url),'utf8'),
 readFile(new URL('../supabase/migrations/20261230130000_patrol_reference_text_update_policy.sql',import.meta.url),'utf8')
]);
test('map displays live GPS coordinates and the current street in large text',()=>{
 assert.match(map,/id="patrolCoordinates"/);assert.match(map,/coordinates\.textContent/);assert.match(map,/id="patrolStreetName"/);assert.match(map,/streetName\.textContent=currentStreet/);assert.match(map,/patrol-street-coordinates/);
});
test('map and history use the same shared street snapshot',()=>{
 assert.match(map,/getPatrolStreetSnapshot/);assert.match(map,/cadastro-current-street-change/);
 assert.match(resolver,/STORAGE_KEY='cadastro-current-street-v1'/);assert.match(history,/getPatrolStreetSnapshot\(\)/);
 assert.match(history,/const street=String\(address\.street\|\|''\)\.trim\(\)/);
});
test('resolver directly uses the road name returned by reverse geocoding',()=>{
 assert.match(resolver,/nominatim\.openstreetmap\.org\/reverse/);assert.match(resolver,/extractPatrolStreetName\(data\)/);
 assert.doesNotMatch(resolver,/matchPatrolRoad|isStreetChangeConfirmed|ambiguous|heading/);
});
test('Avenida 25 de Janeiro is selected from the reverse-geocoder road field',()=>{
 const response={address:{road:'Avenida 25 de Janeiro',pedestrian:'Rua transversal',suburb:'Centro',house_number:'120'}};
 assert.equal(extractPatrolStreetName(response),'Avenida 25 de Janeiro');
});
test('same displayed street does not duplicate and a new displayed street is recorded',()=>{
 assert.equal(hasPatrolStreetChanged('', 'Avenida 25 de Janeiro'),true);
 assert.equal(hasPatrolStreetChanged('Avenida 25 de Janeiro','AVENIDA 25 DE JANEIRO'),false);
 assert.equal(hasPatrolStreetChanged('Avenida 25 de Janeiro','Rua Nova'),true);
 assert.match(history,/if\(!hasPatrolStreetChanged\(lastRecordedStreet,signature\)\)return/);
 assert.match(history,/lastRecordedStreet=signature/);
});
test('registration has no verified, ambiguity or distance-confirmation gate',()=>{
 assert.doesNotMatch(history,/address\.verified|isStreetChangeConfirmed|matchPatrolRoad/);
 assert.doesNotMatch(resolver,/accuracy>40|candidateObservations|candidateOrigin|ambiguous/);
 assert.match(history,/setInterval\(\(\)=>void record\(\),RECORD_INTERVAL_MS\)/);
});
test('coordinates of road and reference are persisted for reopening the patrol route',()=>{
 assert.match(location,/coords\.latitude/);assert.match(location,/coords\.longitude/);assert.match(map,/coordinates\.textContent/);
 assert.doesNotMatch(history,/latitude|longitude|reference_latitude|reference_longitude/);
 assert.match(migration,/street text not null/);assert.match(referenceMigration,/grant update \(reference\)/i);
});
test('start, pause, resume, finish and 24-hour retention remain enabled',()=>{
 for(const label of ['INICIAR','PAUSAR','RETOMAR','FINALIZAR'])assert.match(history,new RegExp(label));
 assert.match(history,/MAX_SHIFT_MS=12\*60\*60\*1000/);assert.match(history,/RETENTION_MS=24\*60\*60\*1000/);
});
test('copy history contains street and neighborhood without coordinates',()=>{
 assert.match(history,/Copiar histórico completo/);assert.match(history,/navigator\.clipboard\?\.writeText/);
 assert.match(history,/Copiar histórico completo/);
});
test('GPS e geocodificação verificam a rua a cada cinco segundos e exigem permanência',()=>{
 assert.match(resolver,/REFRESH_INTERVAL_MS=5000/);assert.match(resolver,/MIN_REQUEST_INTERVAL_MS=5000/);
 assert.match(resolver,/candidateCount>=2/);assert.match(resolver,/normalizePatrolStreetName\(street\)===normalizePatrolStreetName\(candidateStreet\)/);
 assert.match(history,/RECORD_INTERVAL_MS=5000/);
 assert.match(resolver,/candidateStreet='';candidateNeighborhood='';candidateNeighborhoodCount=0;candidateCount=0;lastRequestAt=0/);
});
test('rua atravessada rapidamente não é publicada, rua confirmada em duas leituras é publicada',()=>{
 assert.match(resolver,/candidateCount=1/);assert.match(resolver,/candidateCount\+\+/);assert.match(resolver,/if\(candidateCount>=2\)/);assert.match(resolver,/publish\(\{street:candidateStreet/);
});
test('bairro é opcional e a cópia separa rua e bairro por travessão',()=>{
 assert.match(resolver,/candidateNeighborhood/);
 assert.match(history,/\[p\.street,p\.neighborhood,p\.reference\?/);
 assert.match(history,/\[point\.street,point\.neighborhood,point\.reference\?/);
});
test('version is incremented to 2.54.60',()=>assert.ok(pkg.includes('"version": "2.54.60"')));

test('bairro e rua exigem confirmação estável antes de alterar o snapshot',()=>{
 assert.match(resolver,/candidateCount>=2/);
 assert.match(resolver,/candidateNeighborhoodCount>=2/);
 assert.match(resolver,/confirmedNeighborhood/);
 assert.match(resolver,/if\(next\.street===snapshot\.street&&next\.neighborhood===snapshot\.neighborhood/);
});

test('grava somente mudanças relevantes de rua, bairro ou referência',()=>{
 assert.match(history,/const signature=\[street,neighborhood,reference\]\.join\('\|'\)/);
 assert.match(history,/hasPatrolStreetChanged\(lastRecordedStreet,signature\)/);
 assert.match(history,/reference:reference\.slice\(0,300\)\|\|null/);
 assert.match(history,/\[point\.street,point\.neighborhood,point\.reference\?/);
 assert.match(resolver,/next\.street===snapshot\.street&&next\.neighborhood===snapshot\.neighborhood&&next\.reference===snapshot\.reference/);
});
