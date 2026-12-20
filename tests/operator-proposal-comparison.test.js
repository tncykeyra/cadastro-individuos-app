import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('admin proposal review shows original and suggested identity in separate cards', () => {
  for (const text of ['CADASTRO ATUAL', 'SUGESTÃO DO OPERADOR', 'proposal.current_full_name', 'proposal.proposed_full_name', 'proposal.current_cpf_digits', 'proposal.proposed_cpf_digits', 'identity-proposal-comparison-stacked']) {
    assert.ok(source.includes(text), 'missing source marker: ' + text);
  }
});

test('changed name and CPF are explicitly marked', () => {
  assert.ok(source.includes("proposal.current_full_name!==proposal.proposed_full_name?' · ALTERADO'"));
  assert.ok(source.includes("String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?' · ALTERADO'"));
});

test('vehicle proposals show current and suggested plates separately', () => {
  for (const text of ['PLACA ATUAL', 'proposal.current_plate', 'proposal.proposed_plate']) {
    assert.ok(source.includes(text), 'missing source marker: ' + text);
  }
});

test('comparison cards use a vertical layout for narrow screens', () => {
  assert.ok(styles.includes('.identity-proposal-comparison{display:grid;grid-template-columns:minmax(0,1fr)'));
  assert.ok(styles.includes('.identity-proposal-version.is-suggestion'));
});
