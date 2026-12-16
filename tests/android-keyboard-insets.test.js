import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8');

test('APK preserva os insets do teclado virtual e redimensiona a janela ao abrir o IME', () => {
  assert.match(workflow, /WindowInsetsCompat\\.Type\\.ime\\(\\)/);
  assert.match(workflow, /Math\\.max\\(barsInsets\\.bottom, imeInsets\\.bottom\\)/);
  assert.match(workflow, /return insets;/);
  assert.match(workflow, /windowSoftInputMode="adjustResize"/);
  assert.doesNotMatch(workflow, /return WindowInsetsCompat\\.CONSUMED;/);
});
