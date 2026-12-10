import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('campos de anotação, crimes e endereço habilitam sugestões do teclado', () => {
  const start = source.indexOf('function enableRecordTextAssistance(form){');
  const end = source.indexOf('\n}\nasync function showForm', start);
  assert.notEqual(start, -1, 'helper de assistência de texto deve existir');
  assert.notEqual(end, -1, 'helper deve terminar antes de showForm');
  const helper = source.slice(start, end);
  for (const field of ['notes', 'occurrence_notes', 'addressEntry']) {
    assert.ok(helper.includes(`[name="${field}"]`), `campo ${field} deve receber assistência`);
  }
  assert.match(helper, /setAttribute\('autocorrect','on'\)/);
  assert.match(helper, /setAttribute\('spellcheck','true'\)/);
  assert.match(helper, /setAttribute\('autocapitalize','sentences'\)/);
  assert.match(helper, /setAttribute\('autocomplete','on'\)/);
  assert.match(helper, /control\.spellcheck\s*=\s*true/);
  assert.match(helper, /control\.autocorrect\s*=\s*'on'/);
});

test('assistência é aplicada após renderizar o formulário e ao adicionar endereço', () => {
  assert.match(source, /renderRecordDialog\(dialogMarkup\);const form=\$\('#recordForm'\);enableRecordTextAssistance\(form\)/);
  assert.match(source, /addressList\.append\(row\);enableRecordTextAssistance\(form\);input\.focus\(\)/);
});
