import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const sidebar = await readFile(new URL('../src/react/Sidebar.jsx', import.meta.url), 'utf8');

test('release 2.54.5 inclui o distintivo SENATRAN em SVG nos menus', () => {
  assert.equal(pkg.version, '2.54.5');
  assert.match(main, /senatran-shield-frame/);
  assert.match(main, /senatran-face/);
  assert.match(main, /senatran-uniform/);
  assert.match(main, /senatran-cap/);
  assert.match(main, /data-open-senatran="true"/);
  assert.match(sidebar, /<IconMarkup html=\{item\.iconHtml\}\/>/);
  assert.match(styles, /\.app-icon-senatran \.senatran-shield-frame\{fill:#f4c400;stroke:none\}/);
  assert.match(styles, /\.react-sidebar-icon \.app-icon-senatran\{display:block/);
  assert.match(styles, /\.bottom-nav \.nav-item\[data-page="senatran"\] \.app-icon-senatran\{display:block/);
});
