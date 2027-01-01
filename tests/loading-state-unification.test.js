import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const files=['src/main.js','src/react/ui-system.css','src/react/ui/LoadingState.jsx','src/react/ui/loading-state.css','src/react/App.jsx','src/react/CityDashboard.jsx','src/react/GlobalSearch.jsx','src/react/ui/Button.jsx','src/main.js','src/react/RecordsList.jsx','src/react/PersonDetail.jsx','src/react/VehicleDetail.jsx','src/bnmp-search.js'];
const sources=Object.fromEntries(await Promise.all(files.map(async path=>[path,await readFile(new URL('../'+path,import.meta.url),'utf8')])));
test('telas React usam o mesmo componente profissional para estados de espera',()=>{
 for(const path of ['src/react/App.jsx','src/react/CityDashboard.jsx','src/react/GlobalSearch.jsx']){
  assert.match(sources[path],/LoadingState/,'Componente de carregamento ausente em '+path);
 }
 assert.match(sources['src/react/ui/LoadingState.jsx'],/Cadastro Criminal/);
 assert.match(sources['src/react/ui/LoadingState.jsx'],/icon\.svg/);
 assert.match(sources['src/react/ui/LoadingState.jsx'],/aria-busy="true"/);
});
test('inicialização legada mantém a mesma identidade visual e feedback acessível',()=>{
 assert.match(sources['src/main.js'],/app-loading-state--section/);
 assert.match(sources['src/main.js'],/app-loading-state__logo/);
 assert.match(sources['src/main.js'],/app-loading-state__track/);
 assert.match(sources['src/main.js'],/role="status" aria-live="polite" aria-busy="true"/);
});
test('ações com espera mostram feedback e ficam semanticamente ocupadas',()=>{
 assert.match(sources['src/react/ui/Button.jsx'],/aria-busy=\{loading \? true/);
 assert.match(sources['src/react/ui/loading-state.css'],/\.ui-button--loading::after/);
 assert.match(sources['src/bnmp-search.js'],/app-loading-state__track/);
 assert.doesNotMatch(sources['src/bnmp-search.js'],/<span class="bnmp-portal-spinner"/);
});
test('simula clique no nome com cache vazio e extrai foto/nome do próprio card DOM',()=>{
 const source=sources['src/main.js'];
 const start=source.indexOf('function captureRecordPreviewFromElement(');
 const end=source.indexOf('async function openRecordFromUI(',start);
 assert.ok(start>=0&&end>start,'helper DOM precisa existir antes do handler');
 const helper=source.slice(start,end);
 const capture=new Function(helper+'; return captureRecordPreviewFromElement;')();
 const image={currentSrc:'https://cdn.example/foto-miniatura.jpg',src:'https://cdn.example/foto-miniatura.jpg',dataset:{cachePhotoPath:'people/abel/thumb.jpg'}};
 const card={dataset:{openPerson:'person-1'},getAttribute:()=> 'Abrir cadastro de Abel Vaz Filho',querySelector:selector=>selector.startsWith('h3')?{textContent:'Abel Vaz Filho'}:image};
 const preview=capture(card,'people');
 assert.equal(preview.full_name,'Abel Vaz Filho');
 assert.equal(preview.photo_url,'https://cdn.example/foto-miniatura.jpg');
 assert.equal(preview.photos[0].url,'https://cdn.example/foto-miniatura.jpg');
 assert.equal(preview.photos[0].photo_path,'people/abel/thumb.jpg');
});

test('clique no nome captura nome e foto do DOM mesmo com cache vazio',()=>{
 const main=sources['src/main.js'];
 assert.ok(main.includes('function captureRecordPreviewFromElement(element,entity)'));
 assert.ok(main.includes("element.querySelector(person?'h3, h2, [data-record-name], .row-title, strong'"));
 assert.ok(main.includes('image?.currentSrc||image?.src'));
 assert.ok(main.includes('seedRecord=options.seedRecord||domPreview||null'));
 assert.ok(main.includes("seedRecord:captureRecordPreviewFromElement(card,'people')"));
 assert.ok(main.includes("seedRecord:captureRecordPreviewFromElement(personCard,'people')"));
 assert.ok(main.includes("seedRecord:captureRecordPreviewFromElement(vehicleCard,'vehicles')"));
 assert.ok(main.includes('photo_path:seedRecord.photos?.[0]?.photo_path'));
 assert.match(main,/else renderRecordOpeningShell\('people',seedRecord,true\)/);
 assert.match(main,/renderRecordDialog\(markup\);showTrackedDialog\(dialog\)/);
});

test('abertura de ficha usa a identidade única do LoadingState sem prévia genérica',()=>{
 const main=sources['src/main.js'];
 assert.ok(main.includes('function renderRecordOpeningShell(kind,record,popup=false)'));
 assert.match(main,/app-loading-state--section/);
 assert.match(main,/app-loading-state__logo/);
 assert.match(main,/app-loading-state__track/);
 assert.match(main,/Preparando seu espaço de trabalho/);
 assert.doesNotMatch(main,/app-loading-state__preview|record-opening-initial|Preparando ficha do/);
 assert.match(sources['src/react/App.jsx'],/selectedLoading && <LoadingState variant="section" className="record-detail-loading" skeleton \/>/);
 assert.doesNotMatch(sources['src/react/App.jsx'],/preview=\\{\\{|Preparando ficha do indivíduo|Preparando ficha do veículo/);
 assert.match(sources['src/react/ui/LoadingState.jsx'],/app-loading-state__track/);
 assert.match(sources['src/react/ui/LoadingState.jsx'],/Cadastro Criminal/);
});
test('cards legados exibem spinner antes da URL e removem em foto ausente ou erro',()=>{
 const main=sources['src/main.js'];
 assert.ok(main.includes('function cardPhotoPending(label,portrait=false)'));
 assert.ok(main.includes('(!p.photoHydrationComplete&&(p.photo_path||Number(p.photo_count||0)>0?cardPhotoPending'));
 assert.ok(main.includes('(!v.photoHydrationComplete&&(v.photo_path||Number(v.photo_count||0)>0?cardPhotoPending'));
 assert.ok(main.includes('renderCards(selected,false);'));
 assert.ok(main.includes('if(complete)record.photoHydrationComplete=true'));
 assert.ok(main.includes('!p.photoHydrationComplete'));
 assert.ok(main.includes('!v.photoHydrationComplete'));
 assert.ok(main.includes('renderCards(selected,true);'));
});
test('spinner da foto aparece somente durante carregamento e sai em load ou erro',()=>{
 const cards=sources['src/react/RecordsList.jsx'];
 const global=sources['src/react/GlobalSearch.jsx'];
 const css=sources['src/react/ui/loading-state.css'];
 assert.match(cards,/photoLoading = Boolean\(cover\?\.url && loadedPhotoUrl !== cover\.url && failedPhotoUrl !== cover\.url\)/);
 assert.match(cards,/record-photo-loading-indicator/);
 assert.match(cards,/setLoadedPhotoUrl\(cover\.url\)/);
 assert.match(cards,/setFailedPhotoUrl\(cover\.url\)/);
 assert.match(css,/\.record-photo-loading-indicator i/);
 assert.match(cards,/<img src=\{cover\.url\}/);
 assert.match(cards,/react-record-photo-fallback/);
 assert.match(global,/global-search-result-photo-fallback/);
 assert.match(global,/<img src=\{item\.photo_url\}/);
 assert.match(global,/photoLoading = Boolean\(item\.photo_url && !photoLoaded && !photoFailed\)/);
 assert.match(global,/record-photo-loading-indicator/);
 assert.match(global,/setPhotoLoaded\(true\)/);
 assert.match(global,/setPhotoFailed\(true\)/);
});
test('padrão único respeita movimento reduzido, tema escuro e contextos',()=>{
 const css=sources['src/react/ui/loading-state.css'];
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/:root\[data-theme="dark"\]/);
 for(const variant of ['screen','section','inline'])assert.ok(css.includes('app-loading-state--'+variant));
});
