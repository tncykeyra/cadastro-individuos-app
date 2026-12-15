import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../src/bnmp-search.js', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const appSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const userAdminFunction = await readFile(new URL('../supabase/functions/invite-user/index.ts', import.meta.url), 'utf8');

test('Central BNMP abre o portal oficial no PWA e no navegador integrado do APK', () => {
  assert.match(component, /https:\/\/portalbnmp\.cnj\.jus\.br\/#\/pesquisa-peca/);
  assert.match(component, /<iframe[^>]+id="bnmpPortalFrame"/);
  assert.match(component, /Capacitor\.isNativePlatform\(\)/);
  assert.match(component, /Browser\.open\(\{\s*url:\s*PORTAL_URL/);
  assert.match(component, /loadPwaFrame\(\)/);
  assert.match(component, /Abrir em nova aba/);
});


test('No PWA, a seleção de Pesquisa BNMP abre o portal oficial em nova aba sem alterar a navegação do aplicativo', () => {
  assert.match(appSource, /const BNMP_PORTAL_URL='https:\/\/portalbnmp\.cnj\.jus\.br\/#\/pesquisa-peca'/);
  assert.match(appSource, /p\?\.dataset\.page==='bnmp'&&!Capacitor\.isNativePlatform\(\)/);
  assert.match(appSource, /window\.open\(BNMP_PORTAL_URL,'_blank'\)/);
  assert.match(appSource, /bnmpTab\.opener=null/);
  assert.match(appSource, /if\(p\?\.dataset\.page==='bnmp'&&!Capacitor\.isNativePlatform\(\)\)[\s\S]*?return\}if\(p\)\{/);
  assert.match(component, /Browser\.open\(\{\s*url:\s*PORTAL_URL/);
});

test('Central BNMP mantém CAPTCHA e pesquisa sob controle manual do operador', () => {
  assert.match(component, /Faça o CAPTCHA e confirme os dados diretamente no portal/);
  assert.match(component, /não automatiza pesquisas/);
  assert.match(component, /não captura informações da sessão do BNMP/);
});

test('versão atual gera APK Android assinado no workflow principal', () => {
  const versionParts = packageJson.version.split('.');
  assert.equal(versionParts.length, 3);
  assert.ok(versionParts.every(part => part.length > 0 && Number.isInteger(Number(part))));
  assert.match(workflow, /Compilar único APK assinado de lançamento/);
  assert.match(workflow, /verify --verbose --print-certs/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
});

test('Usuários da cidade exibem e-mails sem coluna estreita e permitem remoção local', () => {
  assert.match(appSource, /class="city-user-email"/);
  assert.match(appSource, /data-revoke-city-operator/);
  assert.match(appSource, /revoke-city-operator/);
  assert.match(styles, /\.user-account-row\{grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(userAdminFunction, /other_city_authorizations_preserved: true/);
  assert.match(userAdminFunction, /admin_remove_city_operator/);
  assert.match(userAdminFunction, /authorized_email_city_audit/);
});



test('Administrador local visualiza operadores e administradores vinculados à própria cidade', () => {
  assert.match(appSource, /assignment\?\.role\|\|\(hasCity\?item\.role:null\)/);
  assert.match(userAdminFunction, /\.in\('role', \['operator', 'admin'\]\)/);
});

test('Administrador local só pode remover operador e não pode remover administrador local', () => {
  assert.ok(appSource.includes("cityRole==='operator'?"));
  assert.ok(appSource.includes('Administrador protegido'));
  assert.match(userAdminFunction, /targetCityRole === 'admin'/);
  assert.match(userAdminFunction, /membership\?\.role === 'admin'/);
  assert.match(userAdminFunction, /membership\?\.role === 'operator'/);
});

test('A remoção local usa RPC protegido e os cartões de usuário ficam legíveis em telas estreitas', () => {
  assert.match(userAdminFunction, /caller\.rpc\('admin_remove_city_operator'/);
  assert.match(appSource, /data-revoke-city-operator/);
  assert.match(styles, /#mainContent \.team-panel \.user-account-row\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(styles, /@media\(max-width:620px\)[\s\S]*#mainContent \.team-panel \.user-account-row\{grid-template-columns:minmax\(0,1fr\)/);
});

test('Cartões de usuários usam estrutura responsiva e permitem leitura do e-mail', () => {
  assert.match(appSource, /class="city-user-card"/);
  assert.match(appSource, /class="city-user-details"/);
  assert.match(appSource, /class="city-user-email"/);
  assert.match(styles, /\.user-account-row\{grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(styles, /@media\(max-width:620px\)[\s\S]*\.user-account-row\{grid-template-columns:minmax\(0,1fr\)/);
});
