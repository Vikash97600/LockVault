/**
 * js/crypto.js — Web Crypto API wrapper
 *
 * Handles all cryptographic operations:
 *   - Key derivation (PBKDF2)
 *   - Encryption / Decryption (AES-GCM 256-bit)
 *   - Hashing (SHA-256)
 *   - Secure random generation
 *
 * SECURITY: No keys, salts, IVs, or plaintext passwords are ever persisted.
 *            Only ciphertext + salt + IV are stored.
 */

const PBKDF2_ITERATIONS = 310_000; // OWASP 2023 recommendation
const KEY_LENGTH        = 256;     // AES-256
const SALT_LENGTH       = 32;      // 256-bit salt
const IV_LENGTH         = 12;      // 96-bit IV for AES-GCM (standard)
const HASH_ALGORITHM    = 'SHA-256';
const DERIVE_ALGORITHM  = 'PBKDF2';
const ENCRYPT_ALGORITHM = 'AES-GCM';

// ── Helpers ─────────────────────────────────────

/** Encode a string to UTF-8 bytes */
const encode = (str) => new TextEncoder().encode(str);

/** Decode UTF-8 bytes to a string */
const decode = (buf) => new TextDecoder().decode(buf);

/** Convert ArrayBuffer / Uint8Array to Base64 string */
export function bufferToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/** Convert Base64 string to Uint8Array */
export function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ── Random Generation ────────────────────────────

/** Generate a cryptographically secure random salt (32 bytes) */
export function generateSalt() {
  return crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
}

/** Generate a cryptographically secure random IV (12 bytes) */
export function generateIV() {
  return crypto.getRandomValues(new Uint8Array(IV_LENGTH));
}

// ── Key Derivation ───────────────────────────────

/**
 * Derive an AES-GCM key from a master password using PBKDF2.
 * @param {string} masterPassword
 * @param {Uint8Array} salt
 * @returns {Promise<CryptoKey>}
 */
export async function deriveKey(masterPassword, salt) {
  // Import the raw password as a key material for PBKDF2
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encode(masterPassword),
    { name: DERIVE_ALGORITHM },
    false, // not extractable
    ['deriveKey']
  );

  // Derive an AES-GCM key using PBKDF2
  return crypto.subtle.deriveKey(
    {
      name: DERIVE_ALGORITHM,
      salt: salt,
      iterations: PBKDF2_ITERATIONS,
      hash: HASH_ALGORITHM,
    },
    keyMaterial,
    { name: ENCRYPT_ALGORITHM, length: KEY_LENGTH },
    false, // not extractable
    ['encrypt', 'decrypt']
  );
}

// ── Hashing ──────────────────────────────────────

/**
 * Compute SHA-256 of (password + salt) for fast wrong-password detection.
 * This hash is stored alongside the encrypted vault; it reveals nothing
 * about the actual password because the salt is random and unique.
 * @param {string} password
 * @param {Uint8Array} salt
 * @returns {Promise<string>} Base64-encoded hash
 */
export async function hashPassword(password, salt) {
  const combined = new Uint8Array(encode(password).length + salt.length);
  combined.set(encode(password), 0);
  combined.set(salt, encode(password).length);
  const hash = await crypto.subtle.digest(HASH_ALGORITHM, combined);
  return bufferToBase64(hash);
}

// ── Encryption ───────────────────────────────────

/**
 * Encrypt a plaintext string with AES-GCM.
 * @param {CryptoKey} key   — derived via deriveKey()
 * @param {string}    plain — data to encrypt
 * @returns {Promise<{ ciphertext: string, iv: string }>} Base64-encoded values
 */
export async function encrypt(key, plain) {
  const iv = generateIV();
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: ENCRYPT_ALGORITHM, iv },
    key,
    encode(plain)
  );
  return {
    ciphertext: bufferToBase64(cipherBuffer),
    iv: bufferToBase64(iv),
  };
}

/**
 * Decrypt a ciphertext back to a plain string with AES-GCM.
 * @param {CryptoKey} key        — same key used for encryption
 * @param {string}    ciphertext — Base64-encoded ciphertext
 * @param {string}    ivB64      — Base64-encoded IV
 * @returns {Promise<string>} Decrypted plain text
 * @throws {DOMException} if key is wrong or data is corrupt
 */
export async function decrypt(key, ciphertext, ivB64) {
  const iv = base64ToBuffer(ivB64);
  const cipherBuffer = base64ToBuffer(ciphertext);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: ENCRYPT_ALGORITHM, iv },
    key,
    cipherBuffer
  );
  return decode(plainBuffer);
}
