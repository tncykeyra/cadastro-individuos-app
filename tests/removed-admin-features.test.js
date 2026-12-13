import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('recursos administrativos removidos não reaparecem na interface', () => {
  assert.doesNotMatch(source, /Revisão Inteligente|renderSmartReviewPage/);
  assert.doesNotMatch(source, /Fotos duplicadas|dedupePeoplePhotos|dedupe-person-photos/);
  assert.doesNotMatch(source, /E-mail sem Google|passwordUserForm|create-password-user/);
  assert.doesNotMatch(source, /\[\['review',/);
});
