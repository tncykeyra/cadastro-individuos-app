import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNationwideWarrantCsv, findWarrantNameCandidates, inferWarrantStateFromFilename } from '../src/national-warrant-review.js';

test('interpreta nomes, filiação, processo, UF e situação sem descartar estados não pendentes', () => {
  const csv='Número;Nome;Alcunha;Nome da mãe;Nome do pai;Número do processo;Estado;Situação\n' +
    '0001;João Carlos da Silva;Joãozinho;Maria da Silva;Pedro Silva;0000001-12.2024.8.26.0001;São Paulo;Pendente\n' +
    '0002;Ana Souza;;Rita Souza;Carlos Souza;0000002-13.2023.8.26.0002;SP;Cumprido';
  const result=parseNationwideWarrantCsv(csv);
  assert.equal(result.records.length,2);
  assert.equal(result.records[0].state,'SP');
  assert.equal(result.records[0].mother_name,'Maria da Silva');
  assert.equal(result.records[0].father_name,'Pedro Silva');
  assert.equal(result.records[0].process_number,'0000001-12.2024.8.26.0001');
  assert.equal(result.records[1].status,'Cumprido');
});

test('usa a UF selecionada quando a planilha não tem estado', () => {
  const result=parseNationwideWarrantCsv('Nome,Número do processo,Situação\nJoão Silva,00000011220248260001,Pendente','SP');
  assert.equal(result.records[0].state,'SP');
  assert.equal(result.rowsMissingState,0);
});

test('marca linhas sem UF para que o operador resolva antes da conferência', () => {
  const result=parseNationwideWarrantCsv('Nome,Número do processo\nJoão Silva,123');
  assert.equal(result.rowsMissingState,1);
  assert.equal(result.records[0].state,'UF não identificada');
});

test('compara somente o nome completo igual, normalizando caixa, acentos e espaços', () => {
  const records=[
    {full_name:'JOÃO  CARLOS DA SILVA',source_row:2},
    {full_name:'João Carlos Silva',source_row:3},
    {full_name:'Maria Souza',source_row:4}
  ];
  const people=[
    {id:'p1',full_name:'Joao Carlos da Silva'},
    {id:'p2',full_name:'João Carlos Silva'},
    {id:'p3',full_name:'José Eduardo Silva'}
  ];
  const matches=findWarrantNameCandidates(records,people);
  assert.deepEqual(matches[0].candidates.map(person=>person.id),['p1']);
  assert.equal(matches[0].candidates[0].confidence,1);
  assert.deepEqual(matches[1].candidates.map(person=>person.id),['p2']);
  assert.equal(matches[2].candidates.length,0);
});

test('identifies state from spreadsheet filenames for batch uploads', () => {
  assert.equal(inferWarrantStateFromFilename('mandados_SP_2026.csv'),'SP');
  assert.equal(inferWarrantStateFromFilename('BNMP_São Paulo.csv'),'SP');
  assert.equal(inferWarrantStateFromFilename('reportes-gerais.csv'),'');
});


test('recovers a row with an unmatched opening quote instead of aborting the CSV', () => {
  const csv='Nome;Número do processo;Estado;Situação\n"João da Silva;0000001-12.2024.8.26.0001;SP;Pendente';
  const result=parseNationwideWarrantCsv(csv);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].full_name,'João da Silva');
  assert.equal(result.records[0].state,'SP');
  assert.equal(result.records[0].status,'Pendente');
});


test('não considera o mesmo processo duplicidade quando os nomes das pessoas são diferentes', async () => {
  const { findExistingWarrantRows } = await import('../src/national-warrant-review.js');
  const rows = [
    { full_name: 'João Silva', process_number: '0000001-12.2024.8.26.0001', cpf_digits: '52998224725' },
    { full_name: 'Maria Souza', process_number: '0000001-12.2024.8.26.0001', cpf_digits: '11144477735' }
  ];
  const warrants = [
    { id: 'w1', process_number_digits: '00000011220248260001', full_name: 'João Silva', cpf_digits: '52998224725', city_id: 'c1', status: 'pending' }
  ];
  const result = findExistingWarrantRows(rows, warrants);
  assert.equal(result[0].existing_warrant_match_type, 'identity');
  assert.equal(result[0].existing_warrants[0].id, 'w1');
  assert.equal(result[1].existing_warrant_match_type, 'identity');
});

test('usa nome e CPF quando ambos estão disponíveis e não confunde homônimos', async () => {
  const { findExistingWarrantRows } = await import('../src/national-warrant-review.js');
  const warrants = [
    { id: 'w1', full_name: 'João da Silva', cpf_digits: '52998224725', status: 'pending' }
  ];
  const result = findExistingWarrantRows([
    { full_name: 'JOAO DA SILVA', cpf_digits: '52998224725' },
    { full_name: 'João da Silva', cpf_digits: '11144477735' },
    { full_name: 'João da Silva' }
  ], warrants);
  assert.equal(result[0].existing_warrant_match_type, 'identity');
  assert.equal(result[1].existing_warrant_match_type, '');
  assert.equal(result[2].existing_warrant_match_type, 'identity');
});

test('aceita planilha regional sem coluna de estado ou sigla UF', () => {
  const result = parseNationwideWarrantCsv('Nome;Número do processo;CPF\\nJoão Silva;0000001-12.2024.8.26.0001;529.982.247-25');
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].state, 'UF não identificada');
  assert.equal(result.records[0].cpf_digits, '52998224725');
  assert.equal(result.rowsMissingState, 1);
});

test('sinaliza a mesma pessoa pelo nome mesmo sem nascimento ou filiação', async () => {
  const { findExistingWarrantRows } = await import('../src/national-warrant-review.js');
  const result = findExistingWarrantRows([
    { full_name: 'João da Silva', birth_date: '03/02/1980', mother_name: 'Maria da Silva', father_name: 'José da Silva' },
    { full_name: 'João da Silva', birth_date: '03/02/1980' }
  ], [
    { id: 'w1', full_name: 'João da Silva', birth_date: '1980-02-03', mother_name: 'Maria da Silva', father_name: 'José da Silva', status: 'pending' }
  ]);
  assert.equal(result[0].existing_warrant_match_type, 'identity');
  assert.equal(result[1].existing_warrant_match_type, '');
});


test('aceita o nome completo do estado na coluna e no nome do arquivo', () => {
  const inColumn = parseNationwideWarrantCsv('Nome;Estado;Número do processo\nJoão Silva;Estado do Acre;0000001-12.2024.8.01.0001');
  assert.equal(inColumn.records[0].state, 'AC');
  assert.equal(inColumn.rowsMissingState, 0);

  const byFilename = parseNationwideWarrantCsv('Nome;Número do processo\nJoão Silva;0000001-12.2024.8.01.0001', inferWarrantStateFromFilename('acre.csv'));
  assert.equal(byFilename.records[0].state, 'AC');
  assert.equal(byFilename.rowsMissingState, 0);
  assert.equal(inferWarrantStateFromFilename('mandados-Estado-do-Acre-2026.csv'), 'AC');
});

test('não aceita sigla de estado inválida como UF', () => {
  const result = parseNationwideWarrantCsv('Nome;Estado\nJoão Silva;XX');
  assert.equal(result.rowsMissingState, 1);
});



test('exclui candidato com CPF divergente mesmo quando o nome completo coincide', () => {
  const rows=[{full_name:'João Carlos da Silva',cpf_digits:'52998224725'}];
  const people=[{id:'cpf-divergente',full_name:'João Carlos da Silva',cpf_digits:'11144477735'}];
  const result=findWarrantNameCandidates(rows,people)[0];
  assert.equal(result.candidates.length,0);
  assert.equal(result.excluded_candidates[0].id,'cpf-divergente');
  assert.match(result.excluded_candidates[0].exclusion_reason,/CPF/);
});

test('afunila homônimos com nascimento e filiação das anotações ou de mandados confirmados', () => {
  const rows=[{
    full_name:'João Carlos da Silva',
    birth_date:'03/02/1980',
    mother_name:'Maria da Silva',
    father_name:'Pedro da Silva'
  }];
  const people=[
    {
      id:'notes-match',
      full_name:'JOÃO CARLOS DA SILVA',
      birthday:'1980-02-03',
      notes:'Nome da mãe: Maria da Silva\nNome do pai: Pedro da Silva',
      city_id:'c1'
    },
    {
      id:'pdf-match',
      full_name:'João Carlos da Silva',
      city_id:'c2',
      linked_warrants:[{birth_date:'1980-02-03',mother_name:'Maria da Silva',father_name:'Pedro da Silva'}]
    },
    {
      id:'homonym',
      full_name:'João Carlos da Silva',
      birthday:'1975-09-10',
      notes:'Nome da mãe: Ana Souza\nNome do pai: José Souza',
      city_id:'c3'
    }
  ];
  const result=findWarrantNameCandidates(rows,people)[0];
  assert.deepEqual(new Set(result.candidates.map(person=>person.id)),new Set(['notes-match','pdf-match']));
  assert.equal(result.candidates.find(person=>person.id==='notes-match').evidence_matches.length,3);
  assert.equal(result.excluded_candidates[0].id,'homonym');
  assert.match(result.excluded_candidates[0].exclusion_reason,/Divergência/);
});
