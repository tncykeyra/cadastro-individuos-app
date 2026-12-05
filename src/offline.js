const DB_NAME = 'cadastro-offline-first-v1';
const DB_VERSION = 2;
const ALLOWED_TABLES = new Set(['people', 'vehicles', 'person_vehicle_links', 'person_relationships']);
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 5 * 60 * 1000;
let dbPromise;
let deviceKeyPromise;
let syncRunning = false;

export function isOfflineSupported() {
  return typeof indexedDB !== 'undefined' && typeof crypto !== 'undefined' && !!crypto.subtle;
}

export function retryDelay(attempts, random = Math.random) {
  const exponent = Math.max(0, Math.min(8, Number(attempts) || 0));
  const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** exponent));
  return Math.floor(ceiling * (0.75 + random() * 0.25));
}

export function validateMutation(mutation) {
  if (!mutation || !mutation.userId) throw new Error('A operação precisa estar vinculada ao usuário autenticado.');
  if (!ALLOWED_TABLES.has(mutation.table)) throw new Error('Tabela não permitida para sincronização offline.');
  if (!['insert', 'update'].includes(mutation.operation)) throw new Error('Operação offline não permitida.');
  if (!mutation.payload || typeof mutation.payload !== 'object' || Array.isArray(mutation.payload)) throw new Error('Dados da operação inválidos.');
  if (!mutation.payload.id || !(mutation.cityId || mutation.payload.city_id)) throw new Error('O registro precisa de identificador e cidade.');
  return true;
}

function openDb() {
  if (!isOfflineSupported()) return Promise.resolve(null);
  if (!dbPromise) dbPromise = new Promise(resolve => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (!db.objectStoreNames.contains('device')) db.createObjectStore('device', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'key' });
      const recordsStore = event.target.transaction.objectStore('records');
      if (!recordsStore.indexNames.contains('user_city_table')) {
        recordsStore.createIndex('user_city_table', ['user_id', 'city_id', 'table'], { unique: false });
      }
      if (!db.objectStoreNames.contains('mutations')) {
        const store = db.createObjectStore('mutations', { keyPath: 'id' });
        store.createIndex('created_at', 'created_at');
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; resolve(null); };
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha no armazenamento local.'));
  });
}

async function deviceKey(db) {
  if (!deviceKeyPromise) deviceKeyPromise = (async () => {
    const store = db.transaction('device', 'readonly').objectStore('device');
    const saved = await requestValue(store.get('aes-gcm-v1')).catch(() => null);
    if (saved?.key) return saved.key;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await new Promise((resolve, reject) => {
      const tx = db.transaction('device', 'readwrite');
      tx.objectStore('device').put({ id: 'aes-gcm-v1', key });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Não foi possível proteger os dados locais.'));
    });
    return key;
  })().catch(error => { deviceKeyPromise = null; throw error; });
  return deviceKeyPromise;
}

async function seal(value, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)), version: 1 };
}

async function unseal(value, key) {
  if (!value || value.version !== 1) return null;
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(value.iv) }, key, new Uint8Array(value.data));
  return JSON.parse(new TextDecoder().decode(clear));
}

export async function cacheRecords({ userId, cityId, table, rows, count = rows?.length || 0, ttl = 300000, scope = 'all' }) {
  if (!userId || !cityId || !ALLOWED_TABLES.has(table) || !Array.isArray(rows)) return false;
  const db = await openDb();
  if (!db) return false;
  try {
    const key = await deviceKey(db);
    const cacheKey = [userId, cityId, table, scope].join(':');
    const encrypted = await seal(rows, key);
    await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put({ key: cacheKey, user_id: userId, city_id: cityId, table, count, encrypted, updated_at: Date.now(), expires_at: Date.now() + ttl });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

export async function getCachedRecords({ userId, cityId, table, scope = 'all', withMetadata = false }) {
  if (!userId || !cityId || !ALLOWED_TABLES.has(table)) return null;
  const db = await openDb();
  if (!db) return null;
  try {
    const cacheKey = [userId, cityId, table, scope].join(':');
    const item = await requestValue(db.transaction('records', 'readonly').objectStore('records').get(cacheKey));
    if (!item?.encrypted || item.user_id !== userId || item.city_id !== cityId) return null;
    const rows = await unseal(item.encrypted, await deviceKey(db));
    return withMetadata ? { rows, count: Number(item.count ?? rows?.length ?? 0), updated_at: item.updated_at, expires_at: item.expires_at } : rows;
  } catch { return null; }
}

export async function getCachedRecordPages({ userId, cityId, table }) {
  if (!userId || !cityId || !['people', 'vehicles'].includes(table)) return [];
  const db = await openDb();
  if (!db) return [];
  try {
    const store = db.transaction('records', 'readonly').objectStore('records');
    // Consulta somente o cache da cidade, usuário e tabela solicitados.
    const items = await requestValue(store.indexNames.contains('user_city_table')
      ? store.index('user_city_table').getAll([userId, cityId, table])
      : store.getAll());
    const allPages = items.filter(item => item.user_id === userId && item.city_id === cityId && item.table === table && String(item.key).includes(':'+table+':page:'));
    const snapshotPages = allPages.filter(item => String(item.key).includes(':'+table+':page:offline-snapshot:'));
    const selected = (snapshotPages.length ? snapshotPages : allPages).sort((a,b)=>Number(a.updated_at||0)-Number(b.updated_at||0));
    const key = await deviceKey(db), byId = new Map();
    for (const item of selected) {
      try {
        const rows = await unseal(item.encrypted, key);
        for (const row of rows || []) if (row?.id) byId.set(String(row.id), row);
      } catch { /* Ignora somente o fragmento de cache danificado. */ }
    }
    return [...byId.values()];
  } catch { return []; }
}

export async function pruneCachedRecordSnapshots({ userId, cityId, table, generation }) {
  if (!userId || !cityId || !['people', 'vehicles'].includes(table) || !generation) return false;
  const db = await openDb();
  if (!db) return false;
  const prefix = [userId, cityId, table, 'page:offline-snapshot:'].join(':');
  const keep = prefix + generation + ':';
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      const request = tx.objectStore('records').openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const key = String(cursor.key || '');
        if (key.startsWith(prefix) && !key.startsWith(keep)) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Não foi possível atualizar o conjunto offline.'));
    });
    return true;
  } catch { return false; }
}

export function mergeQueuedMutation(existing, incoming) {
  validateMutation(incoming);
  if (!existing) return { ...incoming, payload: { ...incoming.payload } };
  const operation = existing.operation === 'insert' ? 'insert' : incoming.operation;
  const merged = {
    ...existing,
    ...incoming,
    id: incoming.id || existing.id || incoming.payload.id,
    operation,
    payload: { ...existing.payload, ...incoming.payload },
  };
  validateMutation(merged);
  return merged;
}

export async function enqueueMutation(mutation) {
  validateMutation(mutation);
  const db = await openDb();
  if (!db) throw new Error('Armazenamento offline indisponível neste aparelho.');
  const key = await deviceKey(db);
  const id = mutation.id || mutation.payload.id;
  const previousRow = await requestValue(db.transaction('mutations', 'readonly').objectStore('mutations').get(id)).catch(() => null);
  let previous = null;
  if (previousRow?.encrypted && previousRow.status !== 'done' && previousRow.user_id === mutation.userId) {
    try { previous = await unseal(previousRow.encrypted, key); } catch { /* Mantém a nova operação independente se o item anterior estiver ilegível. */ }
  }
  const merged = mergeQueuedMutation(previous, { ...mutation, id });
  const encrypted = await seal(merged, key);
  await new Promise((resolve, reject) => {
    const tx = db.transaction('mutations', 'readwrite');
    tx.objectStore('mutations').put({
      id,
      user_id: merged.userId || null,
      city_id: merged.cityId || merged.payload.city_id,
      encrypted,
      created_at: previousRow?.status !== 'done' ? previousRow?.created_at || Date.now() : Date.now(),
      attempts: 0,
      next_attempt_at: 0,
      status: 'pending',
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Não foi possível guardar a operação offline.'));
  });
  return id;
}

export async function getPendingMutations({ userId, table, cityId } = {}) {
  if (!userId) return [];
  const db = await openDb();
  if (!db) return [];
  try {
    const rows = await requestValue(db.transaction('mutations', 'readonly').objectStore('mutations').getAll());
    const key = await deviceKey(db);
    const selected = rows.filter(row => row.user_id === userId && row.status !== 'done' && (!table || row.encrypted) && (!cityId || row.city_id === cityId));
    const result = [];
    for (const row of selected) {
      try {
        const mutation = await unseal(row.encrypted, key);
        if (mutation && (!table || mutation.table === table)) result.push(mutation);
      } catch { /* Um item corrompido não impede a leitura dos demais. */ }
    }
    return result;
  } catch { return []; }
}

export async function enqueuePhoto({ userId, entity, recordId, file, forceCover = false, neverCover = false }) {
  if (!userId || !['people', 'vehicles'].includes(entity) || !recordId || !file) throw new Error('Dados da foto offline inválidos.');
  if (!String(file.type || '').startsWith('image/') || file.size > 5 * 1024 * 1024) throw new Error('A foto deve ser uma imagem de até 5 MB.');
  const db = await openDb();
  if (!db) throw new Error('Armazenamento offline indisponível neste aparelho.');
  const id = crypto.randomUUID();
  const key = await deviceKey(db);
  const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
  const encrypted = await seal({ bytes, name: file.name || 'foto', type: file.type || 'image/jpeg' }, key);
  await new Promise((resolve, reject) => {
    const tx = db.transaction('blobs', 'readwrite');
    tx.objectStore('blobs').put({ id, user_id: userId, entity, record_id: recordId, force_cover: forceCover, never_cover: neverCover, encrypted, status: 'pending', attempts: 0, created_at: Date.now() });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return id;
}

export async function getPendingPhotos(userId) {
  if (!userId) return [];
  const db = await openDb();
  if (!db) return [];
  try {
    const rows = await requestValue(db.transaction('blobs', 'readonly').objectStore('blobs').getAll());
    const key = await deviceKey(db), result = [];
    for (const row of rows.filter(item => item.user_id === userId && item.status !== 'done')) {
      try {
        const content = await unseal(row.encrypted, key);
        result.push({ ...row, file: new File([new Uint8Array(content.bytes)], content.name, { type: content.type }) });
      } catch { /* Preserva o item para revisão, sem interromper a fila. */ }
    }
    return result.sort((a, b) => a.created_at - b.created_at);
  } catch { return []; }
}

export async function updatePendingPhoto(id, changes) {
  const db = await openDb();
  if (!db || !id) return false;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('blobs', 'readwrite'), store = tx.objectStore('blobs'), get = store.get(id);
      get.onsuccess = () => { if (get.result) store.put({ ...get.result, ...changes }); };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

export async function pendingMutationCount(userId) {
  if (!userId) return 0;
  const db = await openDb();
  if (!db) return 0;
  try {
    const rows = (await requestValue(db.transaction('mutations', 'readonly').objectStore('mutations').getAll())).filter(row => row.user_id === userId);
    return rows.filter(row => row.status !== 'done').length;
  } catch { return 0; }
}

async function updateMutation(db, id, changes) {
  await new Promise((resolve, reject) => {
    const tx = db.transaction('mutations', 'readwrite');
    const store = tx.objectStore('mutations');
    const get = store.get(id);
    get.onsuccess = () => { if (get.result) store.put({ ...get.result, ...changes }); };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncPendingMutations(client, { userId, online = () => typeof navigator === 'undefined' || navigator.onLine } = {}) {
  if (syncRunning || !client || !userId || !online()) return { synced: 0, failed: 0, remaining: await pendingMutationCount(userId) };
  const db = await openDb();
  if (!db) return { synced: 0, failed: 0, remaining: 0 };
  syncRunning = true;
  let synced = 0, failed = 0;
  try {
    const rows = await requestValue(db.transaction('mutations', 'readonly').objectStore('mutations').getAll());
    const key = await deviceKey(db);
    rows.sort((a, b) => a.created_at - b.created_at);
    for (const row of rows) {
      if (!online()) break;
      // A fila é compartilhada pelo navegador, mas cada sessão só pode enviar
      // operações criadas pelo próprio usuário autenticado.
      if (row.user_id !== userId) continue;
      if (row.status === 'done' || row.status === 'conflict' || Number(row.next_attempt_at || 0) > Date.now()) continue;
      let mutation;
      try {
        mutation = await unseal(row.encrypted, key);
        if (!mutation || mutation.userId !== userId) throw new Error('A operação offline não pertence ao usuário autenticado.');
        validateMutation(mutation);
        let result;
        if (mutation.operation === 'insert') {
          result = await client.from(mutation.table).upsert(mutation.payload, { onConflict: 'id' }).select('id').maybeSingle();
        } else {
          const { id, ...values } = mutation.payload;
          result = client.from(mutation.table).update(values).eq('id', id);
          if (mutation.table !== 'person_vehicle_links') result = result.eq('city_id', mutation.payload.city_id);
          result = await result.select('id').maybeSingle();
        }
        if (result?.error) throw result.error;
        if (!result?.data?.id) throw new Error('O servidor não confirmou a gravação. A operação será tentada novamente.');
        await updateMutation(db, row.id, { status: 'done', synced_at: Date.now(), last_error: null });
        synced++;
      } catch (error) {
        const attempts = Number(row.attempts || 0) + 1;
        const conflict = ['23505', '42501', 'PGRST301'].includes(String(error?.code || ''));
        await updateMutation(db, row.id, {
          attempts,
          status: conflict ? 'conflict' : 'pending',
          next_attempt_at: conflict ? 0 : Date.now() + retryDelay(attempts),
          last_error: String(error?.message || 'Falha de sincronização').slice(0, 300),
        });
        failed++;
      }
    }
  } finally {
    syncRunning = false;
  }
  return { synced, failed, remaining: await pendingMutationCount(userId) };
}

export async function cacheAppContext(userId, context, ttl = 24 * 60 * 60 * 1000) {
  if (!userId || !context?.profile || !Array.isArray(context.cities) || !context.activeCityId) return false;
  const db = await openDb();
  if (!db) return false;
  try {
    const encrypted = await seal(context, await deviceKey(db));
    await new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key: 'context:' + userId, user_id: userId, encrypted, updated_at: Date.now(), expires_at: Date.now() + ttl });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

export async function getAppContext(userId) {
  if (!userId) return null;
  const db = await openDb();
  if (!db) return null;
  try {
    const item = await requestValue(db.transaction('meta', 'readonly').objectStore('meta').get('context:' + userId));
    if (!item || item.user_id !== userId || Number(item.expires_at || 0) <= Date.now()) return null;
    return await unseal(item.encrypted, await deviceKey(db));
  } catch { return null; }
}

export async function clearOfflineUserData(userId) {
  if (!userId) return;
  const db = await openDb();
  if (!db) return;
  await new Promise(resolve => {
    const tx = db.transaction(['records', 'mutations', 'blobs', 'meta'], 'readwrite');
    for (const name of ['records', 'mutations', 'blobs', 'meta']) {
      const store = tx.objectStore(name);
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const value = cursor.value;
        if (value.user_id === userId || String(value.key || '').startsWith(userId + ':')) cursor.delete();
        cursor.continue();
      };
    }
    tx.oncomplete = tx.onerror = resolve;
  });
}
