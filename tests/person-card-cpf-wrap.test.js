import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
test('CPF não pode quebrar no meio do número nos cartões de indivíduos', async () => {
 const component = await read('src/react/RecordsList.jsx');
 const css = await read('src/react/RecordsList.jsx.css');
 assert.ok(component.includes('className="react-record-card-cpf-line"'));
 assert.ok(component.includes('className="react-record-card-cpf"'));
 assert.match(css, /react-record-card-cpf-line\s*\{[^}]*white-space:\s*nowrap/);
 assert.match(css, /react-record-card-cpf\s*\{[^}]*white-space:\s*nowrap/);
});
