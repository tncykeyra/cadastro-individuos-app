import test from 'node:test';
import assert from 'node:assert/strict';
import { retryDelay, validateMutation, mergeQueuedMutation } from '../src/offline.js';

test('retryDelay aplica espera crescente e limita o máximo', () => {
  assert.equal(retryDelay(0, () => 0), 1500);
  assert.equal(retryDelay(1, () => 0), 3000);
  assert.ok(retryDelay(99, () => 1) <= 300000);
});

test('validateMutation aceita apenas operações seguras de indivíduos e veículos', () => {
  assert.equal(validateMutation({ table: 'people', operation: 'insert', userId: 'u1', payload: { id: 'p1', city_id: 'c1' } }), true);
  assert.equal(validateMutation({ table: 'vehicles', operation: 'update', userId: 'u1', payload: { id: 'v1', city_id: 'c1' } }), true);
  assert.equal(validateMutation({ table: 'person_vehicle_links', operation: 'insert', userId: 'u1', cityId: 'c1', payload: { id: 'l1', person_id: 'p1', vehicle_id: 'v1' } }), true);
  assert.throws(() => validateMutation({ table: 'profiles', operation: 'insert', payload: { id: 'x', city_id: 'c1' } }));
  assert.throws(() => validateMutation({ table: 'people', operation: 'delete', payload: { id: 'x', city_id: 'c1' } }));
  assert.throws(() => validateMutation({ table: 'people', operation: 'insert', payload: { id: 'x' } }));
});

test('validateMutation rejeita payloads que não são objetos', () => {
  assert.throws(() => validateMutation({ table: 'people', operation: 'insert', payload: [] }));
  assert.throws(() => validateMutation(null));
});

test('editar um cadastro criado offline preserva a operação original de inclusão', () => {
  const original = { id: 'p1', userId: 'u1', cityId: 'c1', table: 'people', operation: 'insert', payload: { id: 'p1', city_id: 'c1', full_name: 'NOME ANTIGO', notes: 'A' } };
  const edit = { id: 'p1', userId: 'u1', cityId: 'c1', table: 'people', operation: 'update', payload: { id: 'p1', city_id: 'c1', full_name: 'NOME NOVO', notes: 'B' } };
  const merged = mergeQueuedMutation(original, edit);
  assert.equal(merged.operation, 'insert');
  assert.equal(merged.payload.full_name, 'NOME NOVO');
  assert.equal(merged.payload.notes, 'B');
  assert.equal(merged.payload.city_id, 'c1');
});

test('edições offline sucessivas preservam os campos anteriores e aplicam os valores mais recentes', () => {
  const first = { id: 'v1', userId: 'u1', cityId: 'c1', table: 'vehicles', operation: 'update', payload: { id: 'v1', city_id: 'c1', plate: 'ABC1234', color: 'PRETO' } };
  const next = { id: 'v1', userId: 'u1', cityId: 'c1', table: 'vehicles', operation: 'update', payload: { id: 'v1', city_id: 'c1', plate: 'ABC1D23' } };
  const merged = mergeQueuedMutation(first, next);
  assert.equal(merged.operation, 'update');
  assert.equal(merged.payload.plate, 'ABC1D23');
  assert.equal(merged.payload.color, 'PRETO');
});

test('o cache offline permite armazenar vínculos declarativos de pessoas', () => {
  assert.doesNotThrow(() => validateMutation({
    id: 'relationship-1',
    userId: 'user-1',
    cityId: 'city-1',
    table: 'person_relationships',
    operation: 'insert',
    payload: { id: 'relationship-1', city_id: 'city-1', person_a_id: 'person-1', person_b_id: 'person-2' }
  }));
});


test('a sincronização offline filtra a fila pelo usuário autenticado antes de enviar', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/offline.js', import.meta.url), 'utf8');
  assert.match(source, /if \(row\.user_id !== userId\) continue/);
  assert.match(source, /mutation\.userId !== userId/);
});
