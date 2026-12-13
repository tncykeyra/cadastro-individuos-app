import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../src/bnmp-search.js', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('Central BNMP abre o portal oficial no PWA e no navegador integrado do APK', () => {
  assert.match(component, /https:\/\/portalbnmp\.cnj\.jus\.br\/#\/pesquisa-peca/);
  assert.match(component, /<iframe[^>]+id="bnmpPortalFrame"/);
  assert.match(component, /Capacitor\.isNativePlatform\(\)/);
  assert.match(component, /Browser\.open\(\{\s*url:\s*PORTAL_URL/);
  assert.match(component, /loadPwaFrame\(\)/);
  assert.match(component, /Abrir em nova aba/);
});

test('Central BNMP mantém CAPTCHA e pesquisa sob controle manual do operador', () => {
  assert.match(component, /Faça o CAPTCHA e confirme os dados diretamente no portal/);
  assert.match(component, /não automatiza pesquisas/);
  assert.match(component, /não captura informações da sessão do BNMP/);
});

test('versão 2.53.78 gera APK Android assinado no workflow principal', () => {
  assert.equal(packageJson.version, '2.53.78');
  assert.match(workflow, /Compilar único APK assinado de lançamento/);
  assert.match(workflow, /verify --verbose --print-certs/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
});
