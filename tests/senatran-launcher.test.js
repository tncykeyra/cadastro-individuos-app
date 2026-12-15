import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../src/react/Sidebar.jsx', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8');
const plugin = await readFile(new URL('../android-native/ExternalAppLauncherPlugin.java', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('Fiscalização SENATRAN aparece em seção própria e não navega para uma página interna', () => {
  assert.match(main, /\['senatran','Fiscalização SENATRAN','SISTEMAS INTEGRADOS'\]/);
  assert.match(main, /data-open-senatran/);
  assert.ok(main.includes("senatran:uiIcon('senatran')"));
  assert.ok(main.includes('senatran-shield-frame'));
  assert.ok(main.includes('senatran-face'));
  assert.ok(main.includes('senatran-uniform'));
  assert.ok(main.includes('senatran-cap'));
  assert.match(sidebar, /item\.section/);
  assert.match(sidebar, /data-page=\{item\.id\}/);
  assert.match(sidebar, /data-open-senatran=\{item\.id === 'senatran' \? 'true' : undefined\}/);
});

test('APK chama o plugin Android e a PWA usa Intent explícito sem redirecionar à Google Play', () => {
  assert.match(main, /registerPlugin\('ExternalAppLauncher'\)/);
  assert.match(main, /ExternalAppLauncher\.openSenatran\(\)/);
  assert.match(main, /intent:\/\/\#Intent;action=android\.intent\.action\.MAIN/);
  assert.doesNotMatch(main, /browser_fallback_url/);
  assert.doesNotMatch(main, /play\.google\.com\/store\/apps\/details\?id=/);
});

test('Muralha Connect abre diretamente pelo pacote oficial no PWA e no APK', () => {
  assert.match(main, /const MURALHA_PACKAGE='br\.gov\.sp\.ssp\.detecta'/);
  assert.match(main, /ExternalAppLauncher\.openMuralha\(\)/);
  assert.match(main, /data-open-muralha/);
  assert.match(main, /package='\+MURALHA_PACKAGE/);
  assert.match(plugin, /MURALHA_PACKAGE = "br\.gov\.sp\.ssp\.detecta"/);
  assert.match(plugin, /getLaunchIntentForPackage\(MURALHA_PACKAGE\)/);
  assert.match(plugin, /launchIntent\.setPackage\(MURALHA_PACKAGE\)/);
  assert.match(plugin, /launchIntent\.addCategory\(Intent\.CATEGORY_LAUNCHER\)/);
  assert.match(plugin, /Intent\.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED/);
  assert.match(plugin, /getContext\(\)\.startActivity\(launchIntent\)/);
  assert.match(plugin, /public void openMuralha\(PluginCall call\)/);
  assert.match(workflow, /br\.gov\.sp\.ssp\.detecta/);
});

test('plugin Android abre o pacote oficial ou direciona à loja sem alterar a sessão do Cadastro Criminal', () => {
  assert.match(plugin, /br\.gov\.serpro\.denatran\.fiscalizacaodenatran/);
  assert.match(plugin, /getLaunchIntentForPackage/);
  assert.match(plugin, /getActivity\(\)\.startActivity\(launchIntent\)/);
  assert.match(plugin, /market:\/\/details\?id=/);
  assert.match(plugin, /PLAY_STORE_URL/);
  assert.match(plugin, /call\.resolve\(result\)/);
});

test('workflow copia e registra o plugin e declara a visibilidade do pacote SENATRAN', () => {
  assert.match(workflow, /ExternalAppLauncherPlugin\.java/);
  assert.match(workflow, /registerPlugin\(ExternalAppLauncherPlugin\.class\)/);
  assert.match(workflow, /import br\.com\.cadastrocriminal\.app\.ExternalAppLauncherPlugin/);
  assert.match(workflow, /br\.gov\.serpro\.denatran\.fiscalizacaodenatran/);
  assert.match(workflow, /br\.gov\.sp\.ssp\.detecta/);
});

test('nova integração incrementa a versão única do PWA e do APK', () => {
  assert.equal(pkg.version, '2.54.7');
});
