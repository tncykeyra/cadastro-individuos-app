import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('módulos de fluxos secundários não entram no grafo estático da inicialização', () => {
  assert.doesNotMatch(main, /^import\\s+.*from\\s+['"]\\.\\/(?:native-updater|intelligent-tools|system-tests-panel)\\.js['"]/m);
  assert.doesNotMatch(main, /^import\\s+.*from\\s+['"]\\.\\/react\\/(?:GlobalSearch|VehiclesWorkspace\\.jsx)['"]/m);
  assert.doesNotMatch(main, /^import\\s+['"]\\.\\/operational-productivity\\.css['"]/m);
});

test('ferramentas inteligentes, manutenção e associações carregam sob demanda', () => {
  assert.match(main, /const loadIntelligentTools=\\(\\)=>intelligentToolsPromise\\|\\|\\(intelligentToolsPromise=import\\('\\.\\/intelligent-tools\\.js'\\)/);
  assert.match(main, /const loadSystemTestsPanel=\\(\\)=>systemTestsPanelPromise\\|\\|\\(systemTestsPanelPromise=import\\('\\.\\/system-tests-panel\\.js'\\)/);
  assert.match(main, /const loadVehiclesWorkspaceModule=\\(\\)=>vehiclesWorkspacePromise\\|\\|\\(vehiclesWorkspacePromise=import\\('\\.\\/react\\/VehiclesWorkspace\\.jsx'\\)/);
  assert.match(main, /const \\{renderIntelligentEntry\\}=await loadIntelligentTools\\(\\)/);
  assert.match(main, /const systemTestsModule=isMasterAdmin\\(\\)\\?await loadSystemTestsPanel\\(\\):null/);
  assert.match(main, /const \\{mountAssociationDialog\\}=await loadVehiclesWorkspaceModule\\(\\)/);
});

test('busca global e atualizador nativo são carregados sob demanda', () => {
  assert.match(main, /if\\(!globalSearchComponent\\)[\\s\\S]*?loadGlobalSearchModule\\(\\)/);
  assert.match(main, /if\\(Capacitor\\.isNativePlatform\\(\\)\\)void loadNativeUpdater\\(\\)/);
  assert.match(main, /const \\{checkNativeAppUpdate\\}=await loadNativeUpdater\\(\\)/);
});

test('CSS da produtividade é carregado somente ao abrir a página correspondente', () => {
  assert.match(main, /const loadOperationalProductivityModule=\\(\\)=>import\\('\\.\\/operational-productivity\\.css'\\)\\.then\\(\\(\\)=>import\\('\\.\\/operational-productivity\\.js'\\)\\)/);
});
