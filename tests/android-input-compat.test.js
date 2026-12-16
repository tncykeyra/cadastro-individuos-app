import test from 'node:test';
import assert from 'node:assert/strict';
import { configureTextInput, isStructuredField } from '../src/android-input-compat.js';

function field({ tagName = 'INPUT', type = 'text', id = '', name = '', placeholder = '', inputmode = '', attrs = {} } = {}) {
  const values = new Map(Object.entries(attrs));
  return {
    tagName, type, id, name, inputMode: inputmode, spellcheck: false,
    setAttribute(key, value) { values.set(key, String(value)); },
    getAttribute(key) { return values.get(key) ?? null; },
    hasAttribute(key) { return values.has(key); },
    values
  };
}

test('habilita previsão e correção em campos textuais livres', () => {
  const input = field({ placeholder: 'Observações' });
  assert.equal(configureTextInput(input), true);
  assert.equal(input.getAttribute('autocorrect'), 'on');
  assert.equal(input.getAttribute('spellcheck'), 'true');
  assert.equal(input.getAttribute('autocomplete'), 'on');
  assert.equal(input.getAttribute('autocapitalize'), 'sentences');
});

test('mantém autocorreção desligada em CPF, placa e campos numéricos', () => {
  for (const input of [
    field({ id: 'cpf' }),
    field({ name: 'placa_veiculo' }),
    field({ inputmode: 'numeric' }),
    field({ type: 'email' })
  ]) {
    assert.equal(isStructuredField(input), true);
    assert.equal(configureTextInput(input), false);
    assert.equal(input.getAttribute('autocorrect'), 'off');
    assert.equal(input.getAttribute('spellcheck'), 'false');
  }
});

test('mantém o campo de senha sem assistência de texto', () => {\n  const input = field({ type: 'password' });\n  assert.equal(configureTextInput(input), false);\n});\n\ntest('não sobrescreve configuração explícita do formulário', () => {
  const input = field({ attrs: { autocomplete: 'given-name', autocapitalize: 'words' } });
  configureTextInput(input);
  assert.equal(input.getAttribute('autocomplete'), 'given-name');
  assert.equal(input.getAttribute('autocapitalize'), 'words');
});

test('não altera campos marcados para não receber autocorreção', () => {
  const input = field({ attrs: { 'data-no-autocorrect': '' } });
  assert.equal(configureTextInput(input), false);
  assert.equal(input.getAttribute('autocorrect'), null);
});
