/**
 * js/import.js — Encrypted vault import
 *
 * Validates the structure of an imported backup JSON file.
 * The caller must re-authenticate (derive key + decrypt) after import.
 */

const SUPPORTED_VERSIONS = [1];

/**
 * Parse and validate an imported vault backup file.
 *
 * @param {File} file — The selected .json file
 * @returns {Promise<{ vault: object, salt: string, hash: string, hint: string, version: number }>}
 * @throws {Error} if the file is invalid or unsupported
 */
export async function parseImportFile(file) {
  if (!file || file.type !== 'application/json') {
    throw new Error('Invalid file type. Please select a LockVault .json backup file.');
  }

  const text = await file.text();

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON. The backup file may be corrupted.');
  }

  // ── Structural validation ────────────────────────
  if (data.appName !== 'LockVault') {
    throw new Error('This file is not a LockVault backup.');
  }

  if (!SUPPORTED_VERSIONS.includes(data.version)) {
    throw new Error(`Unsupported backup version: ${data.version}. Please use a newer version of LockVault.`);
  }

  if (!data.vault?.ciphertext || !data.vault?.iv) {
    throw new Error('Backup file is missing encrypted vault data. The file may be corrupted.');
  }

  if (!data.salt) {
    throw new Error('Backup file is missing encryption salt. The file may be corrupted.');
  }

  if (!data.hash) {
    throw new Error('Backup file is missing verification hash. The file may be corrupted.');
  }

  return {
    vault: {
      ciphertext: data.vault.ciphertext,
      iv:         data.vault.iv,
    },
    salt:    data.salt,
    hash:    data.hash,
    hint:    data.hint ?? '',
    version: data.version,
    exportedAt: data.exportedAt ?? null,
  };
}
