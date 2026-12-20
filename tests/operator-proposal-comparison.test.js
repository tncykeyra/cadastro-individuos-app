import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('admin proposal review shows the original record and operator suggestion in separate cards', () => {
  assert.match(source, /CADASTRO ATUAL/);
  assert.match(source, /SUGESTÃO DO OPERADOR/);
  assert.match(source, /proposal\.current_full_name/);
  assert.match(source, /proposal\.proposed_full_name/);
  assert.match(source, /proposal\.current_cpf_digits/);
  assert.match(source, /proposal\.proposed_cpf_digits/);
  assert.match(source, /identity-proposal-comparison-stacked/);
});

test('changed identity fields are explicitly marked', () => {
  assert.match(source, /proposal\.current_full_name!==proposal\.proposed_full_name\?' · ALTERADO'/);
  assert.match(source, /String\(proposal\.current_cpf_digits\|\|'\)\)!==String\(proposal\.proposed_cpf_digits\|\|'\)\?' · ALTERADO'/);
});

test('vehicle plate proposals show current and proposed plates separately', () => {
  assert.match(source, /PLACA ATUAL/);
  assert.match(source, /proposal\.current_plate/);
  assert.match(source, /proposal\.proposed_plate/);
});

test('comparison cards use a vertical layout suitable for narrow APK and PWA screens', () => {
  assert.match(styles, /\.identity-proposal-comparison\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
  assert.match(styles, /\.identity-proposal-version\.is-suggestion/);
});
