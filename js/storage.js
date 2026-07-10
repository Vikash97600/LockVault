/**
 * js/storage.js — Persistent storage layer
 *
 * Primary:  IndexedDB  (async, large payloads, transactional)
 * Fallback: localStorage (synchronous, 5 MB limit)
 *
 * Only encrypted blobs and non-sensitive metadata are ever persisted.
 */

const DB_NAME    = 'LockVaultDB';
const DB_VERSION = 1;
const STORE_VAULT = 'vault';
const STORE_META  = 'meta';

// ── IndexedDB helpers ────────────────────────────

let _db = null;

/** Open (or create) the IndexedDB database */
async function openDB() {
  if (_db) return _db;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess  = (e) => { _db = e.target.result; resolve(_db); };
    request.onerror    = (e) => reject(e.target.error);
    request.onblocked  = ()  => reject(new Error('IndexedDB blocked by another tab'));
  });
}

/** Execute an IDB transaction returning a promise of the result */
async function idbTransaction(storeName, mode, operation) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req   = operation(store);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ── Detect storage backend ────────────────────────

let useIDB = true;

async function detectBackend() {
  try {
    await openDB();
    useIDB = true;
  } catch {
    useIDB = false;
    console.warn('[Storage] IndexedDB unavailable, falling back to localStorage.');
  }
}

// Call once at module load
detectBackend();

// ── Vault (encrypted blob) ────────────────────────

const VAULT_ID  = 'main';
const LS_VAULT  = 'lv_vault';
const LS_META   = 'lv_meta';

/**
 * Save the encrypted vault blob.
 * @param {{ ciphertext: string, iv: string }} encryptedVault
 */
export async function saveVault(encryptedVault) {
  if (useIDB) {
    await idbTransaction(STORE_VAULT, 'readwrite', (store) =>
      store.put({ id: VAULT_ID, ...encryptedVault })
    );
  } else {
    localStorage.setItem(LS_VAULT, JSON.stringify(encryptedVault));
  }
}

/**
 * Load the encrypted vault blob.
 * @returns {Promise<{ciphertext: string, iv: string} | null>}
 */
export async function loadVault() {
  if (useIDB) {
    const row = await idbTransaction(STORE_VAULT, 'readonly', (store) =>
      store.get(VAULT_ID)
    );
    if (!row) return null;
    const { id: _id, ...rest } = row;
    return rest;
  } else {
    const raw = localStorage.getItem(LS_VAULT);
    return raw ? JSON.parse(raw) : null;
  }
}

// ── Metadata (salt, hash, hint, settings) ─────────

/**
 * Save non-sensitive metadata.
 * @param {object} meta — { salt, hash, hint, version, lastBackup, settings }
 */
export async function saveMeta(meta) {
  if (useIDB) {
    await idbTransaction(STORE_META, 'readwrite', (store) =>
      store.put({ key: 'main', ...meta })
    );
  } else {
    localStorage.setItem(LS_META, JSON.stringify(meta));
  }
}

/**
 * Load metadata.
 * @returns {Promise<object | null>}
 */
export async function loadMeta() {
  if (useIDB) {
    const row = await idbTransaction(STORE_META, 'readonly', (store) =>
      store.get('main')
    );
    if (!row) return null;
    const { key: _key, ...rest } = row;
    return rest;
  } else {
    const raw = localStorage.getItem(LS_META);
    return raw ? JSON.parse(raw) : null;
  }
}

/**
 * Check if a vault has been created (first-launch detection).
 * @returns {Promise<boolean>}
 */
export async function vaultExists() {
  const meta = await loadMeta();
  return meta !== null && !!meta.salt;
}

/**
 * Completely wipe all stored vault data.
 */
export async function clearAll() {
  if (useIDB) {
    await idbTransaction(STORE_VAULT, 'readwrite', (store) => store.clear());
    await idbTransaction(STORE_META, 'readwrite',  (store) => store.clear());
  } else {
    localStorage.removeItem(LS_VAULT);
    localStorage.removeItem(LS_META);
  }
  _db = null; // force re-open on next use
}
