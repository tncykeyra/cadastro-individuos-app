import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const dashboard = await readFile(new URL('../src/react/CityDashboard.jsx', import.meta.url), 'utf8');
const quality = await readFile(new URL('../src/react/cadastro-quality.js', import.meta.url), 'utf8');

test('painel declara os dados e o callback usados no primeiro render', () => {
  assert.match(dashboard, /const \[visibleQualityData, setVisibleQualityData\] = React\.useState\(qualityData\)/);
  assert.match(dashboard, /const dismissLocalDuplicate = pair =>/);
  assert.match(dashboard, /markDuplicatePairNotDuplicate\(pair\.left, pair\.right\)/);
  assert.match(dashboard, /removeDuplicatePairFromQualityResult\(current/);
});

test('auditoria protege o acesso ao armazenamento restrito do Android WebView', () => {
  assert.match(quality, /const defaultStorage = \(\) => \{ try \{ return globalThis\.localStorage \|\| null; \} catch \{ return null; \} \}/);
  assert.doesNotMatch(quality, /storage = globalThis\.localStorage/);
});

test('decisão persistida continua filtrando somente o par dispensado', () => {
  assert.match(quality, /filterDismissedDuplicatePairs\(allPairs\)/);
  assert.match(quality, /cadastro-quality:not-duplicate:v1/);
});

test('renderização do painel está protegida por ErrorBoundary com recuperação', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(dashboard, /export class CityDashboardErrorBoundary extends React\.Component/);
  assert.match(dashboard, /getDerivedStateFromError/);
  assert.match(dashboard, /Recarregar painel/);
  assert.match(main, /CityDashboardErrorBoundary/);
  assert.match(main, /React\.createElement\(CityDashboardErrorBoundary/);
});
