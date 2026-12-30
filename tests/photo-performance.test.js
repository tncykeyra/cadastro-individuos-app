import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_PHOTO_TRANSFORM,
  getOptimizedCardPhotoUrl,
  isCardPhotoUrlTransformed,
  rememberCardPhotoFallback,
  clearCardPhotoUrlCache,
} from '../src/photo-performance.js';

test('miniaturas dos cards usam URLs assinadas privadas limitadas a 480 px', async () => {
  const calls = [];
  const storage = {
    async createSignedUrl(...args) {
      calls.push(args);
      return { data: { signedUrl: 'https://private.example/signed-thumb' }, error: null };
    },
  };
  const result = await getOptimizedCardPhotoUrl({
    storage, userId: 'user-a', path: 'city/person/photo.jpg',
    fallbackUrl: 'https://private.example/signed-original', now: () => 1000,
  });

  assert.equal(result, 'https://private.example/signed-thumb');
  assert.equal(isCardPhotoUrlTransformed({ userId: 'user-a', path: 'city/person/photo.jpg', url: result }), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'city/person/photo.jpg');
  assert.equal(calls[0][1], 3600);
  assert.deepEqual(calls[0][2], { transform: CARD_PHOTO_TRANSFORM });
  assert.deepEqual(CARD_PHOTO_TRANSFORM, {
    width: 480, height: 480, resize: 'contain', quality: 72,
  });
});

test('URLs transformadas são reutilizadas por usuário e nunca cruzam sessões', async () => {
  const calls = [];
  const storage = {
    async createSignedUrl(path, expiry, options) {
      calls.push({ path, expiry, options });
      return { data: { signedUrl: 'https://private.example/' + calls.length }, error: null };
    },
  };
  const request = (userId, fallbackUrl) => getOptimizedCardPhotoUrl({
    storage, userId, path: 'city/shared-path/photo.jpg', fallbackUrl, now: () => 10_000,
  });
  const a1 = await request('user-a', 'original-a');
  const a2 = await request('user-a', 'original-a-2');
  const b1 = await request('user-b', 'original-b');

  assert.equal(a1, a2);
  assert.notEqual(a1, b1);
  assert.equal(calls.length, 2);
});

test('falha ou indisponibilidade de transformações preserva a URL assinada original', async () => {
  let calls = 0;
  const storage = {
    async createSignedUrl() {
      calls += 1;
      return { data: null, error: new Error('Image transformations unavailable') };
    },
  };
  const request = () => getOptimizedCardPhotoUrl({
    storage, userId: 'user-fallback', path: 'city/person/original.jpg',
    fallbackUrl: 'https://private.example/signed-original', now: () => 20_000,
  });

  assert.equal(await request(), 'https://private.example/signed-original');
  assert.equal(await request(), 'https://private.example/signed-original');
  assert.equal(isCardPhotoUrlTransformed({ userId: 'user-fallback', path: 'city/person/original.jpg', url: 'https://private.example/signed-original' }), false);
  assert.equal(calls, 1);
});


test('falha de transformação sem URL original não repete a sondagem durante a sessão', async () => {
  let calls = 0;
  const storage = { async createSignedUrl() { calls += 1; return { data: null, error: new Error('disabled') }; } };
  const args = { storage, userId: 'user-no-fallback', path: 'city/person/no-fallback.jpg' };
  assert.equal(await getOptimizedCardPhotoUrl(args), '');
  assert.equal(await getOptimizedCardPhotoUrl(args), '');
  assert.equal(calls, 1);
});

test('URLs externas e caminhos do Drive não são enviados ao serviço de transformação', async () => {
  let calls = 0;
  const storage = { async createSignedUrl() { calls += 1; return { data: { signedUrl: 'bad' } }; } };
  const external = 'https://drive.google.com/uc?id=abc';
  assert.equal(await getOptimizedCardPhotoUrl({
    storage, userId: 'user-x', path: external, fallbackUrl: external,
  }), external);
  assert.equal(await getOptimizedCardPhotoUrl({
    storage, userId: 'user-x', path: 'drive:abc', fallbackUrl: external,
  }), external);
  assert.equal(calls, 0);
});

test('falha no carregamento da imagem transformada fixa fallback e evita repetição', async () => {
  let calls = 0;
  const storage = {
    async createSignedUrl() {
      calls += 1;
      return { data: { signedUrl: 'https://private.example/transformed' }, error: null };
    },
  };
  const args = {
    storage, userId: 'user-render-error', path: 'city/person/fail.jpg',
    fallbackUrl: 'https://private.example/original', now: () => 30_000,
  };
  const transformed = await getOptimizedCardPhotoUrl(args);
  assert.equal(rememberCardPhotoFallback({
    userId: args.userId, path: args.path, failedUrl: transformed,
    fallbackUrl: args.fallbackUrl, now: () => 30_000,
  }), true);
  assert.equal(await getOptimizedCardPhotoUrl(args), args.fallbackUrl);
  assert.equal(calls, 1);
});

test('cache de URLs assinadas pode ser limpo ao trocar a conta autenticada', async () => {
  let calls = 0;
  const storage = {
    async createSignedUrl() {
      calls += 1;
      return { data: { signedUrl: 'https://private.example/' + calls }, error: null };
    },
  };
  const args = { storage, userId: 'user-clear', path: 'city/person/clear.jpg', fallbackUrl: 'original' };
  const first = await getOptimizedCardPhotoUrl(args);
  clearCardPhotoUrlCache('user-clear');
  const second = await getOptimizedCardPhotoUrl(args);
  assert.notEqual(first, second);
  assert.equal(calls, 2);
});
