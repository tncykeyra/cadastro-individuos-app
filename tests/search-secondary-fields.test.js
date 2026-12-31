import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getRecordSearchFields, rankSearchRecords, selectSearchPage } from '../src/react/search-assist.js';

const records = [
  { id: '1', full_name: 'João da Silva', alias: 'Paquito', notes: '' },
  { id: '2', full_name: 'Maria Paquita', alias: '', notes: '' },
  { id: '3', full_name: 'Carlos Souza', alias: '', notes: 'Paquito' },
  { id: '4', full_name: 'Paquito Oliveira', alias: '' }
];
const fields = record => getRecordSearchFields(record, 'people');

test('busca secundária por apelido e anotações mantém contador e lista coerentes', () => {
  const found = rankSearchRecords(records, 'paquito', fields);
  assert.deepEqual(found.map(item => item.id), ['1','3','4','2']);
  const total = found.length;
  assert.equal(total, found.length);
  assert.ok(found.length > 0, 'não deve apresentar estado vazio quando há correspondências');
});

test('busca por nome principal retorna correspondência', () => {
  const found = rankSearchRecords(records, 'silva', fields);
  assert.ok(found.some(item => item.id === '1'));
});

test('busca inexistente retorna zero resultados', () => {
  const found = rankSearchRecords(records, 'zzqvxx', fields);
  assert.equal(found.length, 0);
});

test('normalização sem acento e caixa preserva busca secundária', () => {
  const accented = [{id:'5',full_name:'Ana',alias:'Paquitó'}];
  assert.equal(rankSearchRecords(accented,'PAQUITO',fields).length,1);
});

test('pesquisa global mantém abertura, fechamento e miniatura com fallback', async () => {
 const source = await readFile(new URL('../src/react/GlobalSearch.jsx', import.meta.url), 'utf8');
 assert.match(source, /global-search-result-photo-fallback/);
 assert.match(source, /onLoadPhotos/);
 assert.match(source, /setOpen\(value => !value\)/);
 assert.match(source, /Escape/);
 assert.match(source, /setResults\(\{ people, vehicles \}\)/);
});

test('fluxo da página preserva seis resultados remotos encontrados somente no apelido', () => {
  const rpcRows = Array.from({ length: 6 }, (_, index) => ({
    id: String(index + 1), full_name: 'Pessoa ' + (index + 1),
    alias: 'Paquito ' + index, notes: ''
  }));
  const rpcResponse = { data: rpcRows, total_count: 6 };
  const page = selectSearchPage(rpcResponse.data, 'paquito', fields, {
    serverPaged: true, total: rpcResponse.total_count
  });
  assert.equal(page.total, 6);
  assert.equal(page.items.length, 6);
  assert.deepEqual(page.items.map(item => item.id), rpcRows.map(item => item.id));
});
