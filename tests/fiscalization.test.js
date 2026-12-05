import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFiscalizationSearch, safeFiscalizationUrl } from '../src/fiscalization.js';

test('normaliza acentos, caixa e espaços na pesquisa de fiscalização', () => {
  assert.equal(normalizeFiscalizationSearch('  ÁLCOOL   Etilômetro  '), 'alcool etilometro');
});

test('aceita apenas referências HTTP e HTTPS', () => {
  assert.equal(safeFiscalizationUrl('https://www.gov.br/transportes'), 'https://www.gov.br/transportes');
  assert.equal(safeFiscalizationUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeFiscalizationUrl('javascript:alert(1)'), '');
  assert.equal(safeFiscalizationUrl('data:text/html,teste'), '');
  assert.equal(safeFiscalizationUrl(''), '');
});

test('rejeita URL malformada', () => {
  assert.equal(safeFiscalizationUrl('nao-e-url'), '');
});
