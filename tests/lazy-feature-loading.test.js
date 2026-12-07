import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('módulos secundários são carregados somente quando a função é acessada', () => {
  assert.doesNotMatch(main, /import\s+\{\s*buildRecordPdf\s*\}\s+from\s+['"]\.\/pdf\.js['"]/);
  assert.doesNotMatch(main, /import\s+\{[^}]*renderFiscalizationPage[^}]*\}\s+from\s+['"]\.\/fiscalization\.js['"]/);
  assert.doesNotMatch(main, /import\s+\{[^}]*renderVehicleInterestPage[^}]*\}\s+from\s+['"]\.\/vehicle-interest\.js['"]/);
  assert.match(main, /import\(['"]\.\/pdf\.js['"]\)/);
  assert.match(main, /import\(['"]\.\/fiscalization\.js['"]\)/);
  assert.match(main, /import\(['"]\.\/vehicle-interest\.js['"]\)/);
});

test('ações de fiscalização são registradas uma única vez após abrir o módulo', () => {
  assert.match(main, /if\(!fiscalizationActionsWired\)\{wireFiscalizationActions/);
  assert.doesNotMatch(main, /createClient\(config\.url,config\.key,[\s\S]{0,300}wireFiscalizationActions/);
});

test('a geração de PDF continua usando o mesmo construtor após carregamento sob demanda', () => {
  assert.match(main, /const \{buildRecordPdf\}=await import\(['"]\.\/pdf\.js['"]\)/);
  assert.match(main, /buildRecordPdf\(\{title,recordName,sections,photos:embeddedPhotos(?:,includePreview:false)?\}\)/);
});
