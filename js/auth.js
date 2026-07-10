/**
 * js/auth.js — Authentication & session management
 *
 * Handles:
 *  - First-launch vault creation
 *  - Login (key derivation + vault decryption)
 *  - Auto-lock timer
 *  - Session key management (in-memory only)
 */

import {
  deriveKey,
  encrypt,
  decrypt,
  generateSalt,
  hashPassword,
  bufferToBase64,
  base64ToBuffer,
} from './crypto.js';

import {
  saveVault,
  loadVault,
  saveMeta,
  loadMeta,
  vaultExists,
  clearAll,
} from './storage.js';

import { showToast, confirmDialog } from './utils.js';
import { DEFAULT_SETTINGS } from './settings.js';

// ── Vault schema ─────────────────────────────────

const VAULT_VERSION = 1;

export function createEmptyVault(settings = {}) {
  return {
    version: VAULT_VERSION,
    entries: [],
    categories: [],
    settings: { ...DEFAULT_SETTINGS, ...settings },
  };
}

// ── Session (in-memory only) ─────────────────────

let _sessionKey  = null; // CryptoKey — never persisted
let _vaultData   = null; // Decrypted vault object
let _autoLockTimer = null;
let _inactivityTimer = null;

export function getSessionKey()  { return _sessionKey; }
export function getVaultData()   { return _vaultData; }
export function isUnlocked()     { return _sessionKey !== null; }

/** Update the in-memory vault object (call after every CRUD change) */
export function setVaultData(vault) { _vaultData = vault; }

// ── First Launch Setup ───────────────────────────

/**
 * Create a new vault with the given master password.
 * @param {string} masterPassword
 * @param {string} hint
 * @returns {Promise<void>}
 */
export async function setupVault(masterPassword, hint = '') {
  const salt = generateSalt();

  // Derive encryption key
  const key  = await deriveKey(masterPassword, salt);

  // Compute password hash for fast-fail on future logins
  const hash = await hashPassword(masterPassword, salt);

  // Create and encrypt an empty vault
  const emptyVault = createEmptyVault();
  const plain      = JSON.stringify(emptyVault);
  const { ciphertext, iv } = await encrypt(key, plain);

  // Persist encrypted data
  await saveVault({ ciphertext, iv });
  await saveMeta({
    salt:    bufferToBase64(salt),
    hash,
    hint:    hint.trim(),
    version: VAULT_VERSION,
    lastBackup: null,
    settings: emptyVault.settings,
  });

  // Set session
  _sessionKey = key;
  _vaultData  = emptyVault;
}

// ── Login ────────────────────────────────────────

/**
 * Unlock the vault with the master password.
 * @param {string} masterPassword
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export async function unlockVault(masterPassword) {
  try {
    const meta = await loadMeta();
    if (!meta) return { success: false, error: 'No vault found. Please reload the page.' };

    const salt = base64ToBuffer(meta.salt);

    // Fast-fail: compare password hash before attempting full decryption
    const inputHash = await hashPassword(masterPassword, salt);
    if (inputHash !== meta.hash) {
      return { success: false, error: 'Incorrect master password.' };
    }

    // Derive key and decrypt vault
    const key      = await deriveKey(masterPassword, salt);
    const stored   = await loadVault();
    if (!stored) return { success: false, error: 'Vault data not found. The storage may be corrupted.' };

    const plainText = await decrypt(key, stored.ciphertext, stored.iv);
    const vault     = JSON.parse(plainText);

    _sessionKey = key;
    _vaultData  = vault;

    return { success: true };
  } catch (err) {
    console.error('[Auth] Unlock failed:', err);
    return { success: false, error: 'Incorrect master password or corrupted vault.' };
  }
}

// ── Save (encrypt & persist) ──────────────────────

/**
 * Encrypt the current in-memory vault and save it.
 * Called after every CRUD change.
 */
export async function persistVault() {
  if (!_sessionKey || !_vaultData) throw new Error('Vault is locked.');

  const plain = JSON.stringify(_vaultData);
  const { ciphertext, iv } = await encrypt(_sessionKey, plain);
  await saveVault({ ciphertext, iv });
}

// ── Lock ─────────────────────────────────────────

/**
 * Lock the vault — wipe session key and vault from memory.
 */
export function lockVault() {
  _sessionKey = null;
  _vaultData  = null;
  stopAutoLock();
}

// ── Auto-lock ─────────────────────────────────────

let _autoLockMins = 0;
let _lastActivity = Date.now();
let _onLockCallback = null;

export function setAutoLockCallback(fn) { _onLockCallback = fn; }

/** Reset the inactivity timer on user interaction */
export function resetActivityTimer() {
  _lastActivity = Date.now();
}

/** Start the auto-lock watchdog */
export function startAutoLock(minutes) {
  stopAutoLock();
  _autoLockMins = minutes;

  if (minutes <= 0) {
    updateAutoLockDisplay('Off');
    return;
  }

  _autoLockTimer = setInterval(() => {
    const idle = (Date.now() - _lastActivity) / 60_000;
    const remaining = Math.max(0, _autoLockMins - idle);

    if (remaining <= 0) {
      stopAutoLock();
      lockVault();
      _onLockCallback?.();
    } else {
      const mins = Math.floor(remaining);
      const secs = Math.floor((remaining - mins) * 60);
      updateAutoLockDisplay(`${mins}:${String(secs).padStart(2, '0')}`);
    }
  }, 5_000); // Check every 5 s
}

/** Stop the auto-lock watchdog */
export function stopAutoLock() {
  if (_autoLockTimer) {
    clearInterval(_autoLockTimer);
    _autoLockTimer = null;
  }
  updateAutoLockDisplay('Off');
}

function updateAutoLockDisplay(text) {
  const el = document.getElementById('auto-lock-timer-display');
  if (el) el.textContent = `Auto-lock: ${text}`;
}

// ── Change Master Password ────────────────────────

/**
 * Change the master password by deriving a new key and re-encrypting the vault.
 * @param {string} currentPassword
 * @param {string} newPassword
 * @param {string} newHint
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export async function changeMasterPassword(currentPassword, newPassword, newHint = '') {
  if (!_sessionKey || !_vaultData) {
    return { success: false, error: 'Vault is locked.' };
  }

  try {
    const meta = await loadMeta();
    if (!meta) return { success: false, error: 'No vault metadata found.' };

    const salt = base64ToBuffer(meta.salt);

    // Verify current master password
    const currentHash = await hashPassword(currentPassword, salt);
    if (currentHash !== meta.hash) {
      return { success: false, error: 'Incorrect current master password.' };
    }

    // Generate new salt and derive new key
    const newSaltVal = generateSalt();
    const newKey = await deriveKey(newPassword, newSaltVal);
    const newHash = await hashPassword(newPassword, newSaltVal);

    // Re-encrypt the existing vault data with the new key
    const plain = JSON.stringify(_vaultData);
    const { ciphertext, iv } = await encrypt(newKey, plain);

    // Save the new vault and metadata
    await saveVault({ ciphertext, iv });
    await saveMeta({
      salt: bufferToBase64(newSaltVal),
      hash: newHash,
      hint: newHint.trim(),
      version: meta.version ?? VAULT_VERSION,
      lastBackup: meta.lastBackup ?? null,
      settings: _vaultData.settings || {},
    });

    // Update in-memory session key
    _sessionKey = newKey;

    return { success: true };
  } catch (err) {
    console.error('[Auth] Change master password failed:', err);
    return { success: false, error: err.message || 'Failed to change master password.' };
  }
}

// ── Reset / Delete Vault ─────────────────────────

/** Permanently delete all vault data */
export async function resetVault() {
  lockVault();
  await clearAll();
}

