import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const files=['src/react/ui/LoadingState.jsx','src/react/ui/loading-state.css','src/react/App.jsx','src/react/CityDashboard.jsx','src/react/GlobalSearch.jsx','src/react/ui/Button.jsx','src/main.js','src/react/RecordsList.jsx','src/react/PersonDetail.jsx','src/react/VehicleDetail.jsx','src/bnmp-search.js'];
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
test('fichas e resultados preservam feedback de abertura acessível',()=>{
 assert.match(sources['src/react/RecordsList.jsx'],/aria-busy=\{isOpening\}/);
 assert.match(sources['src/react/GlobalSearch.jsx'],/aria-busy=\{opening\}/);
 assert.match(sources['src/react/PersonDetail.jsx'],/loading=/);
 assert.match(sources['src/react/VehicleDetail.jsx'],/loading=/);
});
test('cards e miniaturas nunca exibem spinner sobre a foto',()=>{
 const cards=sources['src/react/RecordsList.jsx'];
 const global=sources['src/react/GlobalSearch.jsx'];
 const css=sources['src/react/ui/loading-state.css'];
 assert.doesNotMatch(cards,/react-record-photo-loader|photoPending/);
 assert.doesNotMatch(css,/react-record-photo-loader/);
 assert.match(cards,/<img src=\{cover\.url\}/);
 assert.match(cards,/react-record-photo-fallback/);
 assert.match(global,/global-search-result-photo-fallback/);
 assert.match(global,/<img src=\{item\.photo_url\}/);
 assert.doesNotMatch(global,/spinner|loader.*photo|photo.*loader/i);
});
test('padrão único respeita movimento reduzido, tema escuro e contextos',()=>{
 const css=sources['src/react/ui/loading-state.css'];
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/:root\[data-theme="dark"\]/);
 for(const variant of ['screen','section','inline'])assert.ok(css.includes('app-loading-state--'+variant));
});
