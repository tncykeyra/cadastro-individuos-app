import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('módulos de fluxos secundários não entram no grafo estático da inicialização', () => {
  assert.ok(!main.includes("from './native-updater.js'"));
  assert.ok(!main.includes("from './intelligent-tools.js'"));
  assert.ok(!main.includes("from './system-tests-panel.js'"));
  assert.ok(!main.includes("from './react/VehiclesWorkspace.jsx'"));
  assert.ok(!main.includes("from './react/GlobalSearch.jsx'"));
  assert.ok(!main.includes("import './operational-productivity.css'"));
});

test('ferramentas inteligentes, manutenção e associações carregam sob demanda', () => {
  assert.ok(main.includes("const loadIntelligentTools=()=>intelligentToolsPromise||(intelligentToolsPromise=import('./intelligent-tools.js')"));
  assert.ok(main.includes("const loadSystemTestsPanel=()=>systemTestsPanelPromise||(systemTestsPanelPromise=import('./system-tests-panel.js')"));
  assert.ok(main.includes("const loadVehiclesWorkspaceModule=()=>vehiclesWorkspacePromise||(vehiclesWorkspacePromise=import('./react/VehiclesWorkspace.jsx')"));
  assert.ok(main.includes("const {renderIntelligentEntry}=await loadIntelligentTools()"));
  assert.ok(main.includes("const systemTestsModule=isMasterAdmin()?await loadSystemTestsPanel():null"));
  assert.ok(main.includes("const {mountAssociationDialog}=await loadVehiclesWorkspaceModule()"));
});

test('busca global e atualizador nativo são carregados sob demanda', () => {
  assert.ok(main.includes("loadGlobalSearchModule().then(()=>syncGlobalSearch())"));
  assert.ok(main.includes("if(Capacitor.isNativePlatform())void loadNativeUpdater()"));
  assert.ok(main.includes("const {checkNativeAppUpdate}=await loadNativeUpdater()"));
});

test('CSS da produtividade é carregado somente ao abrir a página correspondente', () => {
  assert.ok(main.includes("const loadOperationalProductivityModule=()=>import('./operational-productivity.css').then(()=>import('./operational-productivity.js'))"));
});
