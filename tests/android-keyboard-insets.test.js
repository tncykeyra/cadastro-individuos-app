import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8');
const inputCompat = await readFile(new URL('../src/android-input-compat.js', import.meta.url), 'utf8');

test('APK redimensiona a janela ao abrir o teclado virtual sem alterar o tipo de entrada do Gboard', () => {
  assert.match(workflow, /windowSoftInputMode="adjustResize"/);
  assert.match(workflow, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(workflow, /view\.setPadding\(view\.getPaddingLeft\(\), barsInsets\.top, view\.getPaddingRight\(\), barsInsets\.bottom\)/);
  assert.match(workflow, /ViewCompat\.requestApplyInsets\(content\)/);
  assert.doesNotMatch(workflow, /Type\.ime\(\)|Math\.max\(barsInsets\.bottom, imeInsets\.bottom\)/);
});

test('campos de texto livre mantêm autocorreção e sugestões disponíveis ao Gboard', () => {
  assert.match(inputCompat, /autocorrect', 'on'/);
  assert.match(inputCompat, /spellcheck', 'true'/);
  assert.match(inputCompat, /element\.spellcheck = true/);
  assert.match(inputCompat, /isStructuredField/);
});
