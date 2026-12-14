import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('aba Usuários organiza os cinco atalhos em grade responsiva uniforme', () => {
  assert.match(css, /\.team-workspace\s*>\s*\.team-page-tabs\s*\{[^}]*display:grid!important/s);
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(css, /data-team-page="localAdmins"\]\s*\{\s*grid-column:1\/-1/s);
  assert.match(css, /@media\(max-width:380px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)!important/);
});

test('atalhos da aba Usuários mantêm destinos e renderização existentes', () => {
  for (const id of ['authorize', 'authorized', 'users', 'identity', 'localAdmins']) {
    assert.ok(main.includes("['" + id + "'"), 'atalho ausente: ' + id);
  }
  assert.match(main, /querySelectorAll\('\[data-team-page\]'\)/);
  assert.match(main, /state\.teamPage=button\.dataset\.teamPage/);
});
