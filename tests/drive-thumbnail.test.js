import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchPrivateDriveCardThumbnail,
  getDriveThumbnailCandidates,
} from '../supabase/functions/_shared/drive-thumbnail.js';

const originalId = 'original-file-123456789';
const thumbnailId = 'thumbnail-file-12345678';
const imageBytes = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function imageResponse(contentType = 'image/webp', bytes = imageBytes) {
  return new Response(bytes, {
    status: 200,
    headers: { 'Content-Type': contentType, 'Content-Length': String(bytes.length) },
  });
}

test('Drive thumbnailLink requests a 1024px rendition first and keeps the short-lived URL as fallback', async () => {
  const source = 'https://lh3.googleusercontent.com/private-image-token=s220';
  const candidates = getDriveThumbnailCandidates(source);
  assert.deepEqual(candidates, [
    'https://lh3.googleusercontent.com/private-image-token=s1024',
    source,
  ]);

  const calls = [];
  const driveFetch = async url => {
    calls.push(String(url));
    if (String(url).includes('?fields=appProperties,thumbnailLink,thumbnailVersion')) {
      return jsonResponse({ thumbnailLink: source, thumbnailVersion: '41' });
    }
    if (String(url).endsWith('=s1024')) return new Response('not available', { status: 404 });
    if (String(url).endsWith('=s220')) return imageResponse('image/jpeg');
    throw new Error('Unexpected Drive request');
  };

  const result = await fetchPrivateDriveCardThumbnail({
    fileId: originalId,
    accessToken: 'test-token',
    driveFetch,
  });

  assert.equal(result.source, 'drive-thumbnail-link');
  assert.equal(result.version, '41');
  assert.equal(result.contentType, 'image/jpeg');
  assert.deepEqual([...result.bytes], [...imageBytes]);
  assert.ok(calls.some(url => url.endsWith('=s1024')));
  assert.ok(calls.some(url => url.endsWith('=s220')));
  assert.equal(calls.some(url => url.includes('/files/' + originalId + '?alt=media')), false);
});

test('new uploads use a private app-managed thumbnail file stored in Google Drive', async () => {
  const calls = [];
  const driveFetch = async url => {
    const value = String(url);
    calls.push(value);
    if (value.includes('/files/' + originalId + '?fields=appProperties')) {
      return jsonResponse({
        appProperties: {
          cadastroCardThumbnailId: thumbnailId,
          cadastroCardThumbnailVersion: '2',
        },
      });
    }
    if (value.includes('/files/' + thumbnailId + '?fields=appProperties')) {
      return jsonResponse({
        appProperties: { cadastroCardThumbnailOf: originalId, cadastroCardThumbnailVersion: '2' },
        mimeType: 'image/webp',
        size: String(imageBytes.length),
      });
    }
    if (value.endsWith('/files/' + thumbnailId + '?alt=media')) return imageResponse();
    throw new Error('Unexpected Drive request');
  };

  const result = await fetchPrivateDriveCardThumbnail({
    fileId: originalId,
    accessToken: 'test-token',
    driveFetch,
  });

  assert.equal(result.source, 'drive-app-thumbnail');
  assert.equal(result.version, '2');
  assert.equal(result.contentType, 'image/webp');
  assert.deepEqual([...result.bytes], [...imageBytes]);
  assert.ok(calls.some(url => url.includes('/files/' + thumbnailId + '?alt=media')));
  assert.equal(calls.some(url => url.includes('/files/' + originalId + '?alt=media')), false);
});

test('a missing Drive thumbnail returns no list image and never downloads the original', async () => {
  const calls = [];
  const driveFetch = async url => {
    calls.push(String(url));
    return jsonResponse({ appProperties: {}, thumbnailLink: '' });
  };

  const result = await fetchPrivateDriveCardThumbnail({
    fileId: originalId,
    accessToken: 'test-token',
    driveFetch,
  });

  assert.equal(result, null);
  assert.equal(calls.length, 1);
  assert.equal(calls.some(url => url.includes('?alt=media')), false);
});

test('Drive thumbnail URLs must use HTTPS and the Googleusercontent host', () => {
  assert.deepEqual(getDriveThumbnailCandidates('http://lh3.googleusercontent.com/photo=s220'), []);
  assert.deepEqual(getDriveThumbnailCandidates('https://googleusercontent.com.evil.example/photo=s220'), []);
  assert.deepEqual(getDriveThumbnailCandidates('https://lh3.googleusercontent.com.evil.example/photo=s220'), []);
});

test('oversized or non-image Drive thumbnail responses are rejected', async () => {
  const oversized = new Uint8Array(2 * 1024 * 1024 + 1);
  const driveFetch = async url => {
    const value = String(url);
    if (value.includes('?fields=appProperties,thumbnailLink,thumbnailVersion')) {
      return jsonResponse({ thumbnailLink: 'https://lh3.googleusercontent.com/private-token=s1024' });
    }
    if (value.includes('private-token=s1024')) {
      return imageResponse('image/png', oversized);
    }
    throw new Error('Unexpected Drive request');
  };

  const result = await fetchPrivateDriveCardThumbnail({
    fileId: originalId,
    accessToken: 'test-token',
    driveFetch,
  });
  assert.equal(result, null);
});
