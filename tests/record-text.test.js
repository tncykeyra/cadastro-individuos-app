import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preserveRecordText } from '../src/record-text.js';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('normaliza quebras de linha sem remover espaços, tabulações ou linhas vazias', () => {
  assert.equal(preserveRecordText('  início  \r\n\tmeio\r\n\r\nfim  '), '  início  \n\tmeio\n\nfim  ');
});

test('preserva valores vazios e converte valores não textuais de forma segura', () => {
  assert.equal(preserveRecordText(null), '');
  assert.equal(preserveRecordText(undefined), '');
  assert.equal(preserveRecordText(42), '42');
});

test('o salvamento de indivíduos e veículos aplica a normalização somente às anotações', () => {
  assert.match(main, /import \{ preserveRecordText \} from '\.\/record-text\.js'/);
  assert.match(main, /if\(typeof values\.notes==='string'\)values\.notes=preserveRecordText\(values\.notes\)/);
});
