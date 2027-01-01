import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const [main,globalSearch,vehicleDetail,personDetail]=await Promise.all([
 readFile(new URL('../src/main.js',import.meta.url),'utf8'),
 readFile(new URL('../src/react/GlobalSearch.jsx',import.meta.url),'utf8'),
 readFile(new URL('../src/react/VehicleDetail.jsx',import.meta.url),'utf8'),
 readFile(new URL('../src/react/PersonDetail.jsx',import.meta.url),'utf8'),
]);
test('voltar de uma ficha restaura a lista de origem e não uma ficha anterior',()=>{
 assert.match(main,/function captureAppView\(\)\{return\{page:state\.page,selected:null/);
 assert.match(main,/async function restoreAppView\(view\)\{state\.page=view\.page;state\.selected=view\.selected/);
});
test('pesquisa global encaminha a capa já resolvida sem aguardar galerias completas',()=>{
 const start=main.indexOf('onLoadPhotos:async(entity,records)=>{');
 const end=main.indexOf('\n    }\n  }));',start);
 const block=main.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.match(block,/galleryCardPhotoUrls\(paths\)/);
 assert.doesNotMatch(block,/galleryPhotosForRecords/);
 assert.match(globalSearch,/onOpenPerson\?\.\(item\.id, item\)/);
 assert.match(globalSearch,/onOpenVehicle\?\.\(item\.id, item\)/);
});
test('linha do tempo é exibida nas fichas com eventos reais e estado vazio',()=>{
 assert.match(personDetail,/buildRecordTimeline\(\{record:person,photos,patrols:timelineEvents\.filter/);
 assert.match(vehicleDetail,/buildRecordTimeline\(\{record:vehicle,photos\}\)/);
 assert.match(personDetail,/Ainda não há eventos registrados para este cadastro/);
 assert.match(vehicleDetail,/Ainda não há eventos registrados para este cadastro/);
});
test('ficha de veículo não renderiza segundo cabeçalho dentro do workspace',()=>{
 assert.doesNotMatch(vehicleDetail,/<header className="vehicles-react-hero">/);
});
