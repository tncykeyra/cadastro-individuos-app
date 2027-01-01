import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const [main,globalSearch,records,dashboard,styles]=await Promise.all([
 readFile(new URL('../src/main.js',import.meta.url),'utf8'),
 readFile(new URL('../src/react/GlobalSearch.jsx',import.meta.url),'utf8'),
 readFile(new URL('../src/react/RecordsList.jsx',import.meta.url),'utf8'),
 readFile(new URL('../src/react/CityDashboard.jsx',import.meta.url),'utf8'),
 readFile(new URL('../src/styles.css',import.meta.url),'utf8'),
]);
test('abertura por indivíduo/veículo usa um único despachante e bloqueia clique duplicado',()=>{
 assert.match(main,/async function openRecordFromUI\(kind,id,options=\{\}\)/);
 assert.match(main,/recordOpenPromises\.has\(key\)/);
 assert.match(main,/const vehicleCard=e\.target\.closest\('\[data-open-vehicle\]'\)/);
 assert.match(main,/element\.setAttribute\('aria-busy','true'\)/);
 assert.match(main,/onOpen:\(id,recordEntity\)=>openRecordFromUI\(recordEntity,id\)/);
 assert.match(main,/onOpenPerson:\(id,record\)=>\{void openRecordFromUI\('people',id/);
 assert.match(main,/onOpenVehicle:\(id,record\)=>\{void openRecordFromUI\('vehicles',id/);
});
test('cards e resultados globais tornam o nome/foto/placa um alvo acessível com busy imediato',()=>{
 assert.match(records,/aria-busy=\{isOpening\}/);
 assert.match(records,/onClick=\{async \(\) => \{ if \(isOpening\) return/);
 assert.match(globalSearch,/aria-busy=\{opening\}/);
 assert.match(globalSearch,/aria-label=\{'Abrir ficha de ' \+ title\}/);
});
test('pendências de qualidade abrem a ficha específica, não somente a lista',()=>{
 assert.match(dashboard,/onNavigate\(record\.__kind, record\.id\)/);
 assert.match(main,/\['people','vehicles'\]\.includes\(page\)&&teamPage\)\{await openRecordFromUI\(page,teamPage\)/);
});
test('a ficha provisória usa foto/identificação e animação respeita movimento reduzido',()=>{
 assert.match(main,/function renderRecordOpeningShell\(kind,record,popup=false\)/);
 assert.match(main,/aria-busy="true"/);
 assert.match(styles,/\.record-opening-photo img/);
 assert.match(styles,/@media\(prefers-reduced-motion:reduce\)/);
});
