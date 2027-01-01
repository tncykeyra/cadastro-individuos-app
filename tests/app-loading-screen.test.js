import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const [html,main,styles,manifest,pkg,shared]=await Promise.all([
 readFile(new URL('../index.html',import.meta.url),'utf8'),
 readFile(new URL('../src/main.js',import.meta.url),'utf8'),
 readFile(new URL('../src/react/ui-system.css',import.meta.url),'utf8'),
 readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'),
 readFile(new URL('../package.json',import.meta.url),'utf8'),
 readFile(new URL('../src/react/ui/loading-state.css',import.meta.url),'utf8')
]);
test('tela inicial real usa ícone do app, status acessível e etapas de sessão/cidade',()=>{
 assert.match(html,/id="appLoadingScreen"/);
 assert.match(html,/role="status" aria-live="polite"/);
 assert.match(html,/%BASE_URL%icon\.svg/);
 assert.match(main,/setAppBootStage\('Validando sessão'/);
 assert.match(main,/setAppBootStage\('Carregando cidade e permissões'/);
 assert.match(main,/await loadUser\(session\);[\s\S]*?finishAppBoot\(\)/);
});
test('timeout e falha oferecem retry sem remover sessão ou dados locais',()=>{
 assert.match(main,/35000/);
 assert.match(main,/appLoadingRetryButton/);
 assert.match(main,/Sua sessão e seus dados locais foram preservados/);
 assert.match(main,/location\.reload\(\)/);
});
test('transições internas reutilizam o mesmo componente de carregamento',()=>{
 assert.match(main,/function loadingPage\([\s\S]*?app-loading-state--section/);
 assert.match(main,/class="app-loading-state__card(?:\s|")/);
 assert.match(styles,/\.app-loading-screen/);
 assert.match(shared,/\.app-loading-state--section/);
});
test('movimento reduzido é respeitado e o progresso não inventa percentuais',()=>{
 assert.match(styles,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(shared,/\.app-loading-state__track i/);
 assert.doesNotMatch(html,/[0-9]{1,3}%/);
});
test('manifesto mantém nome, ícone e cores coerentes com a tela inicial',()=>{
 const data=JSON.parse(manifest);
 assert.equal(data.name,'Cadastro Criminal');
 assert.equal(data.theme_color,'#50595e');
 assert.ok(data.icons.some(icon=>icon.src.includes('icon.svg')));
 assert.equal(JSON.parse(pkg).version,'2.54.80');
});
