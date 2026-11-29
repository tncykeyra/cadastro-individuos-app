import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const start = main.indexOf('async function renderDashboardReact(forceRefresh=false){');
const end = main.indexOf('\nlet dashboardRenderToken=0;', start);
const source = main.slice(start, end);

test('cache do painel é isolado por usuário, cidade e perfil', () => {
  assert.match(source, /const cacheKey=String\(userId\|\|''\)\+':'\+String\(cityId\)\+':'\+\(admin\?'admin':'operator'\)/);
  assert.match(source, /dashboardStatsCache\.set\(cacheKey/);
});

test('retorno ao painel evita repetir contagens durante a validade do cache', () => {
  assert.match(source, /Date\.now\(\)-cached\.updatedAt<30000/);
  assert.match(source, /if\(cacheFresh&&!forceRefresh\)\{/);
  assert.match(source, /onRefresh:\(\)=>\{void renderDashboardReact\(true\)\}/);
});

test('atualização de fotos não dispara novamente todas as consultas do painel', () => {
  assert.match(source, /refreshDashboardPhotoStats\(\)\.then\(next=>\{[\s\S]*?renderContent\(cached\.stats,cached\.identityCount/);
  assert.doesNotMatch(source, /refreshDashboardPhotoStats\(\)\.then\([^]*?renderDashboardReact\(\)/);
});

test('falha de atualização não renova a validade de dados antigos', () => {
  assert.match(source, /updatedAt:failed&&cached\?cached\.updatedAt:Date\.now\(\)/);
});
