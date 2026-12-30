const SIGNED_URL_EXPIRY_SECONDS = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;
const FALLBACK_CACHE_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;

export const CARD_PHOTO_TRANSFORM = Object.freeze({
  width: 480,
  height: 480,
  resize: 'contain',
  quality: 72,
});

const signedPhotoUrls = new Map();
const pendingPhotoUrls = new Map();
const userCacheEpochs = new Map();

function cacheKey(userId, path) {
  return userId && path ? String(userId) + ':' + String(path) : '';
}

function isPrivateStoragePath(path) {
  const value = String(path || '').trim();
  return Boolean(value)
    && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)
    && !value.startsWith('drive:');
}

function remember(key, entry) {
  signedPhotoUrls.delete(key);
  signedPhotoUrls.set(key, entry);
  while (signedPhotoUrls.size > MAX_CACHE_ENTRIES) {
    signedPhotoUrls.delete(signedPhotoUrls.keys().next().value);
  }
}

/**
 * Signs a resized rendition of a private Storage object for list cards.
 * The caller supplies the already-authorized bucket client. The original signed
 * URL may be supplied as a fallback, or signed in a single bulk request by the
 * caller when transformations are unavailable. Nothing enters the public cache.
 */
export async function getOptimizedCardPhotoUrl({
  storage,
  userId,
  path,
  fallbackUrl = '',
  now = Date.now,
}) {
  const key = cacheKey(userId, path);
  if (!key || !storage || !isPrivateStoragePath(path)) return fallbackUrl;

  const owner = String(userId);
  const epoch = userCacheEpochs.get(owner) || 0;
  const timestamp = now();
  const cached = signedPhotoUrls.get(key);
  if (cached && cached.expiresAt > timestamp) {
    signedPhotoUrls.delete(key);
    signedPhotoUrls.set(key, cached);
    return cached.url || fallbackUrl;
  }
  if (cached) signedPhotoUrls.delete(key);

  const pending = pendingPhotoUrls.get(key);
  if (pending) return (await pending) || fallbackUrl;

  const request = (async () => {
    try {
      const { data, error } = await storage.createSignedUrl(
        String(path),
        SIGNED_URL_EXPIRY_SECONDS,
        { transform: { ...CARD_PHOTO_TRANSFORM } },
      );
      const signedUrl = !error ? String(data?.signedUrl || '') : '';
      if ((userCacheEpochs.get(owner) || 0) !== epoch) return fallbackUrl;
      if (signedUrl) {
        remember(key, {
          url: signedUrl,
          expiresAt: now() + SIGNED_URL_CACHE_MS,
          transformed: true,
        });
        return signedUrl;
      }
    } catch {
      // The original signed URL remains usable when image transforms are disabled.
    }

    if ((userCacheEpochs.get(owner) || 0) !== epoch) return fallbackUrl;
    remember(key, {
      url: fallbackUrl,
      expiresAt: now() + FALLBACK_CACHE_MS,
      transformed: false,
    });
    return fallbackUrl;
  })();

  pendingPhotoUrls.set(key, request);
  try {
    return (await request) || fallbackUrl;
  } finally {
    if (pendingPhotoUrls.get(key) === request) pendingPhotoUrls.delete(key);
  }
}

/**
 * Remembers a failed transformed rendition so the same client does not retry
 * the unsupported/broken transformation on each scroll. The original signed
 * URL is still scoped to the authenticated user's in-memory cache entry.
 */
export function rememberCardPhotoFallback({
  userId,
  path,
  failedUrl,
  fallbackUrl,
  now = Date.now,
}) {
  const key = cacheKey(userId, path);
  if (!key || !fallbackUrl) return false;
  const cached = signedPhotoUrls.get(key);
  if (!cached?.transformed || cached.url !== failedUrl) return false;
  remember(key, {
    url: fallbackUrl,
    expiresAt: now() + FALLBACK_CACHE_MS,
    transformed: false,
  });
  return true;
}

export function isCardPhotoUrlTransformed({ userId, path, url }) {
  const key = cacheKey(userId, path);
  if (!key || !url) return false;
  const cached = signedPhotoUrls.get(key);
  return Boolean(cached?.transformed && cached.url === url);
}

export function clearCardPhotoUrlCache(userId) {
  if (!userId) return;
  const owner = String(userId);
  userCacheEpochs.set(owner, (userCacheEpochs.get(owner) || 0) + 1);
  const prefix = owner + ':';
  for (const key of signedPhotoUrls.keys()) {
    if (key.startsWith(prefix)) signedPhotoUrls.delete(key);
  }
  for (const key of pendingPhotoUrls.keys()) {
    if (key.startsWith(prefix)) pendingPhotoUrls.delete(key);
  }
}
