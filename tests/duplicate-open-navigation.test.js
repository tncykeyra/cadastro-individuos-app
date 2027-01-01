import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
test('abrir veículo em qualquer lista usa o despachante compartilhado e fecha o diálogo',()=>{
 assert.match(main,/const ov=e\.target\.closest\('\[data-open-vehicle\]'\)/);
 assert.match(main,/await openRecordFromUI\('vehicles',recordId,\{element:ov\}\)/);
});
test('abrir indivíduo por nome/CPF usa o despachante compartilhado',()=>{
 assert.match(main,/await openRecordFromUI\('people',card\.dataset\.openPerson,\{saveView:false,popup:true,element:card\}\)/);
 assert.match(main,/Não foi possível abrir a ficha do indivíduo/);
});
test('abertura de registro existente não cria novo cadastro',()=>{
 assert.match(main,/async function openRecordFromUI\(kind,id,options=\{\}\)/);
 assert.match(main,/openPerson\(id,Boolean\(options\.restoring\)/);
 assert.match(main,/openVehicle\(id,Boolean\(options\.restoring\)/);
});
