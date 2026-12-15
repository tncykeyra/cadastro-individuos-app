import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../src/react/Sidebar.jsx', import.meta.url), 'utf8');

test('release 2.54.3 inclui a marca SENATRAN vetorial em todos os menus', () => {
  assert.equal(pkg.version, '2.54.3');
  assert.match(main, /senatran-logo-tile/);
  assert.match(main, /senatran-logo-text/);
  assert.match(main, /data-open-senatran="true"/);
  assert.match(sidebar, /<IconMarkup html=\{item\.iconHtml\}\/>/);
  assert.match(styles, /\.app-icon-senatran \.senatran-logo-tile\{fill:#f4c400;stroke:none\}/);
  assert.match(styles, /\.react-sidebar-icon \.app-icon-senatran\{display:block/);
  assert.match(styles, /\.bottom-nav \.nav-item\[data-page="senatran"\] \.app-icon-senatran\{display:block/);
});
