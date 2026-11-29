import test from 'node:test';
import assert from 'node:assert/strict';
import { retryDelay, validateMutation } from '../src/offline.js';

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
