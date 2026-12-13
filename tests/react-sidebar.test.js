import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, component, styles, index, serviceWorker, pkg] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/Sidebar.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/sidebar.css', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
]);

test('perfil Master também recebe acesso à navegação operacional', () => {
  assert.ok(main.includes("const viewer=state.profile?.role==='viewer'||state.cityRole==='viewer';const allowed=!!state.session&&['operator','admin','master','viewer'].includes(state.profile?.role)"));
  assert.match(main, /function isMasterAdmin\(\)/);
});

test('menu lateral é renderizado em React e preserva os identificadores de navegação', () => {
  assert.match(main, /renderSidebar\(\$\('#sideNav'\)/);
  assert.match(main, /page:state\.page/);
  assert.match(component, /createRoot\(element\)/);
  assert.match(component, /data-page=\{item\.id\}/);
  assert.match(component, /data-open-operator-tour/);
  for (const item of ['dashboard','people','vehicles','warrants','vehicleInterest','fiscalization','smart','review','maintenance','history','team','cities']) {
    assert.ok(main.includes("['" + item + "'"), 'item preservado: ' + item);
  }
});

test('menu React mantém seletor de cidade, alertas e ação de ajuda', () => {
  assert.match(component, /reactCitySwitcher/);
  assert.match(component, /onCityChange/);
  assert.match(component, /nav-alert-badge/);
  assert.match(component, /Como usar/);
});

test('badge de sugestões fica no fluxo do menu e não é cortado pela borda do botão', () => {
  assert.match(styles, /#sideNav \.react-sidebar-item\{overflow:visible;min-width:0\}/);
  assert.match(styles, /#sideNav \.react-sidebar-item \.nav-alert-badge\{[\s\S]*?position:static/);
  assert.match(styles, /flex:0 0 auto/);
  assert.match(styles, /overflow-wrap:anywhere/);
});

test('menu lateral possui animações, responsividade e respeito à preferência de movimento reduzido', () => {
  assert.match(styles, /@keyframes sidebar-item-in/);
  assert.match(styles, /@keyframes sidebar-backdrop-in/);
  assert.match(styles, /@media\(max-width:899px\)/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
  assert.match(styles, /\.react-sidebar-item\.active/);
});

test('menu lateral abre com gesto horizontal da borda esquerda no mobile', () => {
  assert.match(main, /supportsMobileDrawerSwipe/);
  assert.match(main, /touchstart/);
  assert.match(main, /touchmove/);
  assert.match(main, /touchend/);
  assert.match(main, /touch\.clientX>32/);
  assert.match(main, /dx>=72/);
  assert.match(main, /event\.preventDefault\(\)/);
  assert.match(main, /input,textarea,select,\[contenteditable="true"\],\[data-no-drawer-swipe\]/);
  assert.match(main, /openDrawer\(\)/);
});

test('cache, versão e seletor acessível de densidade são atualizados', () => {
  assert.match(index, /styles\.css\?v=196/);
  assert.match(serviceWorker, /cadastro-app-shell-v252/);
  assert.match(JSON.parse(pkg).version, /^\d+\.\d+\.\d+$/, 'a versão deve acompanhar o package.json');
  assert.doesNotMatch(index, /card-density-control/);
});


test('personalização dos menus permite ordenar, incluir e remover serviços', () => {
  assert.match(component, /id="bottomMenuSettingsButton"/);
  assert.match(component, /Personalizar menus/);
  assert.match(main, /cadastro-side-menu-v1:/);
  assert.match(main, /cadastro-bottom-menu-v1:/);
  assert.match(main, /data-menu-list="side"/);
  assert.match(main, /data-menu-list="bottom"/);
  assert.match(main, /dragstart/);
  assert.match(main, /dragover/);
  assert.match(main, /data-menu-add/);
  assert.match(main, /data-menu-remove/);
  assert.match(main, /data-menu-move/);
  assert.match(main, /Salvar organização/);
  assert.match(main, /bottom.length>=5/);
  assert.doesNotMatch(main, /Mapa de patrulhamento/);
  assert.match(main, /id==='productivity'\?'Produtividade':name/);
  assert.match(main, /\$\('#bottomNav'\)\.innerHTML=renderItems\(bottomItems\)/);
  assert.match(main, /productivity:'Produtividade Operacional'/);
});
