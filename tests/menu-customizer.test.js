import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../src/react/Sidebar.jsx', import.meta.url), 'utf8');
const menuPreferences = await readFile(new URL('../src/menu-preferences.js', import.meta.url), 'utf8');

test('personalização de menus suporta arraste por toque no Android e mantém setas acessíveis', () => {
  assert.match(main, /data-menu-drag-handle/);
  assert.match(main, /pointerdown/);
  assert.match(main, /pointermove/);
  assert.match(main, /pointerup/);
  assert.match(main, /startX:event.clientX,startY:event.clientY/);
  assert.match(main, /elementFromPoint/);
  assert.match(main, /data-menu-origin-list/);
  assert.match(styles, /menu-customizer-grip[\s\S]*?touch-action:none/);
  assert.match(styles, /menu-customizer-reorder button[\s\S]*?min-width:36px/);
});

test('personalização permite restaurar a ordem padrão com Painel da cidade antes de Veículos', () => {
  assert.match(main, /data-menu-reset/);
  assert.match(main, /side=options\.map\(\(\[id\]\)=>id\)/);
  assert.match(main, /\['dashboard','Painel da cidade'\],\['people','Indivíduos'\],\['vehicles','Veículos'\]/);
  assert.match(main, /Restaurar ordem padrão/);
});

test('ordem salva de menus elimina identificadores duplicados sem perder serviços válidos', () => {
  assert.match(main, /\[\.\.\.new Set\(savedBottomItems\.filter\(id=>validBottomIds\.has\(id\)\)\)\]/);
  assert.match(main, /\[\.\.\.new Set\(savedSideItems\.filter\(id=>validSideIds\.has\(id\)\)\)\]/);
});

test('Fiscalização SENATRAN pode ser organizada no menu lateral ou no rodapé inferior', () => {
  assert.match(main, /const SENATRAN_MENU_ITEM=\['senatran','Fiscalização SENATRAN','SISTEMAS INTEGRADOS'\]/);
  assert.match(main, /defaultSideItems\.push\(SENATRAN_MENU_ITEM\)/);
  assert.match(main, /availableBottomItems\.push\(SENATRAN_MENU_ITEM\)/);
  assert.match(main, /canUseLencoisMaps\(\)/);
  assert.match(main, /data-open-senatran="true"/);
  assert.match(main, /senatranPlacementMigrationKey/);
  assert.match(main, /localStorage\.setItem\(sidePreferenceKey,JSON\.stringify\(savedSideItems\)\)/);
  assert.match(main, /menu-customizer-category/);
  assert.match(styles, /\.bottom-nav \.nav-item\[data-page="senatran"\] \.app-icon-senatran/);
});

test('Muralha Connect não aparece nos menus nem mantém código de abertura', () => {
  assert.doesNotMatch(main, /Muralha Connect|MURALHA|muralha|data-open-muralha|openMuralha/);
  assert.doesNotMatch(styles, /data-page="muralha"|app-icon-muralha/);
});
test('layout da aba Usuários mantém todas as seções e controles funcionais', () => {
  assert.match(main, /team-workspace/);
  for (const feature of ['authorize','authorized','users','identity','localAdmins','data-team-tab','data-role-user','data-delete-user','data-authorized-role','data-edit-google-access','data-revoke-google','data-identity-review','data-vehicle-plate-review']) {
    assert.ok(main.includes(feature), 'Funcionalidade preservada: ' + feature);
  }
  assert.match(styles, /team-workspace-intro/);
  assert.match(styles, /team-workspace-content \.user-account-row/);
  assert.match(styles, /@media\(max-width:760px\)/);
});


test('ícone SENATRAN usa marca SVG própria e é renderizado nos menus lateral e inferior', () => {
  assert.match(main, /senatran-shield-frame/);
  assert.match(main, /senatran-face/);
  assert.match(main, /senatran-uniform/);
  assert.match(main, /senatran-cap/);
  assert.match(main, /<span class="nav-icon">'\+iconHtml\+'<\/span>/);
  assert.match(sidebar, /<IconMarkup html=\{item\.iconHtml\}\/>/);
  assert.match(styles, /\.app-icon-senatran \.senatran-shield-frame\{fill:#b68b45/);
  assert.match(styles, /\.react-sidebar-icon \.app-icon-senatran\{display:block/);
  assert.match(styles, /\.bottom-nav .nav-item\[data-page="senatran"\] \.app-icon-senatran\{display:block/);
});

test('Mapas de Lençóis Paulista aparece somente na cidade autorizada e abre o documento oficial', () => {
  assert.match(main, /const canUseLencoisMaps=\(\)=>\{const city=state\.cities\.find\(item=>item\.id===state\.activeCityId\)/);
  assert.match(main, /cityName==='lencois paulista'/);
  assert.match(main, /cadastro-menu-lencois-maps-placement-v1/);
  assert.match(main, /savedSideItems\.push\('lencoisMaps'\)/);
  assert.match(main, /LENCOIS_MAPS_URL='https:\/\/lencoispaulista\.siscam\.com\.br\/arquivo\?Id=73721'/);
  assert.match(main, /allowed&&canUseLencoisMaps\(\)/);
  assert.match(main, /data-open-lencois-maps="true"/);
  assert.match(main, /Browser\.open\(\{url:LENCOIS_MAPS_URL\}\)/);
  assert.match(main, /window\.open\(LENCOIS_MAPS_URL,'_blank'\)/);
  assert.match(main, /Mapas de Lençóis Pta/);
});

test('atalho Mapas de Lençóis Pta é acionável no menu lateral React', () => {
  assert.match(sidebar, /data-open-lencois-maps=\{item\.id === 'lencoisMaps' \? 'true' : undefined\}/);
});

import { readMenuPreference, saveMenuPreferences } from '../src/menu-preferences.js';

function createStorage(initial={}){
  const values=new Map(Object.entries(initial));
  return{
    getItem:key=>values.has(key)?values.get(key):null,
    setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key),
    snapshot:()=>Object.fromEntries(values)
  };
}

test('adicionar qualquer item ao rodapé e salvar persiste a escolha após reabrir',()=>{
  const valid=new Set(['dashboard','people','vehicles','senatran','patrolMap','warrants']);
  const storage=createStorage({side:'["dashboard"]',bottom:'["people","vehicles","patrolMap"]'});
  const saved=saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['dashboard'],bottom:['people','vehicles','senatran','patrolMap'],validIds:valid});
  assert.deepEqual(saved.bottom,['people','vehicles','senatran','patrolMap']);
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),['people','vehicles','senatran','patrolMap']);
});

test('remover qualquer item do rodapé e salvar persiste a remoção após recarregar',()=>{
  const valid=new Set(['dashboard','people','vehicles','senatran','patrolMap','warrants']);
  const storage=createStorage({side:'["dashboard"]',bottom:'["people","vehicles","service","patrolMap"]'});
  saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['dashboard'],bottom:['people','vehicles','patrolMap'],validIds:valid});
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),['people','vehicles','patrolMap']);
});

test('salvar outros itens personalizáveis mantém a ordem e a escolha persistidas',()=>{
  const valid=new Set(['dashboard','people','vehicles','senatran','patrolMap','warrants']);
  const storage=createStorage();
  saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['dashboard'],bottom:['warrants','senatran','people'],validIds:valid});
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),['warrants','senatran','people']);
});

test('preferências antigas válidas continuam carregando e IDs duplicados ou removidos são saneados',()=>{
  const valid=new Set(['people','vehicles','senatran','patrolMap']);
  const storage=createStorage({bottom:'["people","senatran","senatran","legacy-item"]'});
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),['people','senatran']);
});

test('falha na segunda gravação restaura as duas preferências anteriores',()=>{
  const values=new Map([['side','["dashboard"]'],['bottom','["people"]']]);
  let fail=true;
  const storage={
    getItem:key=>values.has(key)?values.get(key):null,
    setItem(key,value){if(key==='bottom'&&fail){fail=false;throw new Error('quota')}values.set(key,String(value))},
    removeItem:key=>values.delete(key)
  };
  assert.throws(()=>saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['dashboard','people'],bottom:['vehicles'],validIds:new Set(['dashboard','people','vehicles'])}),/quota/);
  assert.equal(values.get('side'),'["dashboard"]');
  assert.equal(values.get('bottom'),'["people"]');
});

test('seis atalhos são aceitos por padrão e persistem no rodapé',()=>{
  const valid=new Set(['people','vehicles','senatran','patrolMap','warrants','lencoisMaps']);
  const storage=createStorage();
  const bottom=['people','vehicles','senatran','patrolMap','warrants','lencoisMaps'];
  saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['people'],bottom,validIds:valid});
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),bottom);
});
test('sétimo atalho é recusado com mensagem clara e sem alterar preferências',()=>{
  const valid=new Set(['people','vehicles','senatran','patrolMap','warrants','lencoisMaps','dashboard']);
  const storage=createStorage({side:'["people"]',bottom:'["people","vehicles"]'});
  assert.throws(()=>saveMenuPreferences(storage,{sideKey:'side',bottomKey:'bottom',side:['people'],bottom:['people','vehicles','senatran','patrolMap','warrants','lencoisMaps','dashboard'],validIds:valid,maxBottomItems:6}),/no máximo 6 atalhos/);
  assert.deepEqual(readMenuPreference(storage,'bottom',valid),['people','vehicles']);
});

test('editor visual permite seis atalhos e bloqueia o sétimo com mensagem clara',()=>{
  assert.match(main,/bottom\.length>=6/);
  assert.match(main,/bottom\.length>6/);
  assert.ok(main.includes("'+bottom.length+'/6 atalhos"));
  assert.match(main,/comporta até 6 atalhos/);
});

test('limite padrão de atalhos do rodapé é seis',()=>assert.match(menuPreferences,/maxBottomItems=6/));
