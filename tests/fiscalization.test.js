import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFiscalizationSearch, safeFiscalizationUrl, guideNeedsSourceReview } from '../src/fiscalization.js';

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

test('sinaliza fichas baseadas em transcrição ou anotação sem validação integral', () => {
  assert.equal(guideNeedsSourceReview({ source_note: 'Transcrição de imagem; confirmar a norma vigente.' }), true);
  assert.equal(guideNeedsSourceReview({ source_note: 'Fonte oficial consultada e validada.' }), false);
});
