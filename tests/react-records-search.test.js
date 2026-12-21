import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [component, main, domain, css] = await Promise.all([
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/domain.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx.css', import.meta.url), 'utf8')
]);

test('pesquisa React oferece botão explícito e acionamento por Enter', () => {
  assert.match(component, /onClick=\{submitSearch\}/);
  assert.match(component, /event\.key === 'Enter'[\s\S]*?submitSearch\(\)/);
  assert.match(component, /aria-label="Pesquisar"/);
});

test('pesquisa preserva limpeza automática, limite mínimo e orientação ao operador', () => {
  assert.match(component, /setTimeout\(\(\) => onSearchRef\.current\(searchValue\), 300\)/);
  assert.match(component, /Digite ao menos 3 caracteres úteis/);
  assert.match(domain, /export function isUsefulSearch\(value, minimum = 3\)/);
  assert.match(main, /search_people_list/);
  assert.match(main, /search_vehicles_list/);
  assert.match(main, /loadRelatedSearch\(requestId/);
});

test('cards React formatam CPF e preservam foto e abertura da ficha', () => {
  assert.match(component, /const formattedCpf = formatCpf\(record\.cpf_digits\)/);
  assert.match(component, /record\.photos\?\.find/);
  assert.match(component, /onOpen\(record\.id, entity\)/);
});

test('mesclagem da pesquisa preserva a prioridade da RPC e só ordena alfabeticamente sem termo', () => {
  assert.match(main, /if\(orderColumn&&!isUsefulSearch\(query\)\)values\.sort/);
});

test('pesquisa mantém a raiz React e não rouba o foco durante atualizações', async () => {
  assert.match(main, /if\(!peopleReactRoot\)peopleReactRoot=createRoot\(root\)/);
  assert.match(main, /if\(!vehicleReactRoot\)vehicleReactRoot=createRoot\(root\)/);
  assert.doesNotMatch(main, /if\(peopleReactRoot\)\{peopleReactRoot\.unmount\(\);peopleReactRoot=null\}[\s\S]{0,160}const renderRoot=createRoot\(root\)/);
  assert.doesNotMatch(main, /root\.focus\(\{preventScroll:true\}\);\s*}\s*async function renderRecords\(\)/);
  assert.match(component, /type="text" inputMode="search" enterKeyHint="search"/);
});


test('alfabeto fica logo abaixo da pesquisa em uma faixa horizontal deslizável', () => {
  assert.match(component, /react-records-search-wrap[\s\S]*?react-records-search[\s\S]*?react-record-letters/);
  assert.match(component, /aria-label="Filtrar indivíduos pela inicial"/);
  assert.match(component, /letters\.map\(item => <Button/);
  assert.doesNotMatch(component, /react-records-toolbar[\s\S]{0,220}react-record-letters/);
  assert.match(css, /react-record-letters\{[^}]*overflow-x:auto[^}]*flex-wrap:nowrap/);
  assert.match(css, /-webkit-overflow-scrolling:touch/);
  assert.match(css, /react-record-letters \.ui-button\{flex:0 0 auto/);
});

test('pesquisa React usa debounce de 300 ms e inicia a consulta remota sem aguardar o cache para evitar consultas por tecla', () => {
  assert.match(component, /setTimeout\(\(\) => onSearchRef\.current\(searchValue\), 300\)/);
});

test('consulta remota começa em paralelo à leitura do cache local', () => {
  assert.match(main, /const cachedPromise=readCachedRecords\(cacheKey\);\s*const freshPromise=state\.client\.rpc\(rpc/);
  assert.match(main, /void freshPromise\.then\(async fresh/);
  assert.match(main, /state\.activeCityId!==cityId/);
  assert.match(main, /state\.session\?\.user\?\.id!==userId/);
});

test('pesquisa exibe indicador animado enquanto aguarda e remove ao atualizar os resultados', () => {
  assert.match(component, /const isSearching = usefulSearchLength >= 3 && searchValue\.trim\(\) !== query\.trim\(\)/);
  assert.match(component, /react-record-search-loader/);
  assert.match(component, /Pesquisando registros\.\.\./);
  assert.match(component, /Pesquisa concluída\./);
  assert.match(css, /@keyframes react-record-search-spin/);
  assert.match(css, /prefers-reduced-motion:reduce[^}]*react-record-search-loader/);
});


test('paginação mantém Próxima disponível quando a página está cheia e a contagem do Supabase é subestimada', () => {
  assert.match(main, /const pageCountFloor=rows=>page\*pageSize\+\(rows\?\.length\|\|0\)\+\(\(rows\?\.length\|\|0\)>=pageSize\?1:0\)/);
  assert.match(component, /if \(pages <= 1\) return null/);
  assert.match(main, /state\.listTotal=entity==='people'\?Number\(exact\?\.count\?\?pageCountFloor\(visible\)\):Number\(fresh\.count\?\?pageCountFloor\(visible\)\)/);
});


test('submit da pesquisa no Android usa o valor atual do input e preserva o texto', () => {
  assert.match(component, /searchInputRef = useRef\(null\)/);
  assert.match(component, /onSubmit=\{submitSearch\}/);
  assert.match(component, /searchInputRef\.current\?\.value \?\? searchValue/);
  assert.match(component, /setSearchValue\(submittedValue\)/);
  assert.match(component, /onSearch\(submittedValue\)/);
  assert.match(component, /type="button" className="react-record-search-button" onClick={submitSearch}/);
});
