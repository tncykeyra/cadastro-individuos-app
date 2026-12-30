import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [workflow, config, pkg, source] = await Promise.all([
  readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8'),
  readFile(new URL('../capacitor.config.json', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
]);

test('APK exige package, versão e versionCode crescentes a partir da configuração do aplicativo', () => {
  const { appId } = JSON.parse(config);
  const { version } = JSON.parse(pkg);
  const [, major, minor, patch] = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const expectedVersionCode = Number(major) * 10000 + Number(minor) * 100 + Number(patch);
  assert.equal(appId, 'br.com.cadastrocriminal.app');
  assert.equal(version, '2.54.68');
  assert.equal(expectedVersionCode, 25468);
  assert.match(workflow, /aapt dump badging/);
  assert.match(workflow, /EXPECTED_PACKAGE/);
  assert.match(workflow, /version_code/);
  assert.match(workflow, /25467/);
});

test('APK só passa pela validação com o mesmo certificado da release 2.54.67', () => {
  assert.match(workflow, /871600140eeb5206e37a63b2ec6c284b19d7470f158cf9711f703138ed352106/);
  assert.match(workflow, /409a635067b0858930cac63be7ff10d6605addf3a406b517aff39eb3f0abc96a/);
  assert.match(workflow, /certificate SHA-256 digest/);
  assert.match(workflow, /public key SHA-256 digest/);
  assert.match(workflow, /ACTUAL_VERSION_CODE.*-gt 25467/s);
  assert.match(workflow, /EXPECTED_VERSION_NAME/);
});

test('transformações de fotos não substituem a URL original da ficha nem criam cache público', () => {
  assert.match(source, /getOptimizedCardPhotoUrl/);
  assert.match(source, /fallback_url=originalUrl/);
  assert.match(source, /rememberCardPhotoFallback/);
  assert.match(source, /clearCardPhotoUrlCache\(oldUserId\)/);
  assert.match(source, /createSignedUrl\(source,3600\)/);
  assert.match(source, /const legacyTable=entity==='people'\?'person_photos':'vehicle_photos'/);
});
