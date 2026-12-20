import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('admin proposal review opens the before-and-after cards by default', () => {
  for (const text of ['identity-proposal-disclosure" open', 'COMO ERA · CADASTRO ANTERIOR', 'COMO FICOU · SUGESTÃO DO OPERADOR', 'identity-proposal-diff-summary']) {
    assert.ok(source.includes(text), 'missing source marker: ' + text);
  }
});

test('identity comparison shows original and suggested name and CPF', () => {
  for (const text of ['proposal.current_full_name', 'proposal.proposed_full_name', 'proposal.current_cpf_digits', 'proposal.proposed_cpf_digits']) {
    assert.ok(source.includes(text), 'missing source marker: ' + text);
  }
});

test('changed identity fields are listed and marked', () => {
  assert.ok(source.includes("proposal.current_full_name!==proposal.proposed_full_name?'Nome':null"));
  assert.ok(source.includes("String(proposal.current_cpf_digits||'')!==String(proposal.proposed_cpf_digits||'')?'CPF':null"));
  assert.ok(source.includes("' · ALTERADO'"));
});

test('vehicle proposal also opens current and suggested plates', () => {
  for (const text of ['PLACA ANTERIOR', 'SUGESTÃO DO OPERADOR', 'proposal.current_plate', 'proposal.proposed_plate']) {
    assert.ok(source.includes(text), 'missing source marker: ' + text);
  }
});

test('comparison cards can be collapsed and remain readable on mobile', () => {
  assert.ok(styles.includes('.identity-proposal-disclosure[open]'));
  assert.ok(styles.includes('@media(max-width:480px)'));
  assert.ok(styles.includes('.identity-proposal-disclosure>summary.identity-proposal-disclosure-summary'));
});

test('proposal notification navigates directly to the review tab', () => {
  assert.ok(source.includes("state.teamPage='identity';"));
  assert.ok(source.includes("state.page='team';"));
});
