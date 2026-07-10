/**
 * js/export.js — Encrypted vault export
 *
 * Exports the raw encrypted blob (ciphertext + iv) plus metadata.
 * NEVER decrypts before exporting.
 */

import { bufferToBase64 } from './crypto.js';

const EXPORT_VERSION = 1;
const EXPORT_MIME    = 'application/json';

/**
 * Export the encrypted vault as a downloadable JSON file.
 * The exported file contains only:
 *   - The encrypted ciphertext
 *   - The IV used for encryption
 *   - The salt (needed to re-derive the key on import)
 *   - The password verification hash
 *   - Metadata (version, timestamp, hint)
 *
 * No plaintext passwords are ever written to disk.
 *
 * @param {{ ciphertext: string, iv: string }} encryptedVault
 * @param {{ salt: string, hash: string, hint: string }} meta
 * @returns {string} filename used for the download
 */
export function exportVault(encryptedVault, meta) {
  const timestamp = new Date().toISOString();

  const exportData = {
    appName:   'LockVault',
    version:   EXPORT_VERSION,
    exportedAt: timestamp,
    hint:      meta.hint ?? '',
    salt:      meta.salt,
    hash:      meta.hash,
    vault: {
      ciphertext: encryptedVault.ciphertext,
      iv:         encryptedVault.iv,
    },
  };

  const json     = JSON.stringify(exportData, null, 2);
  const blob     = new Blob([json], { type: EXPORT_MIME });
  const url      = URL.createObjectURL(blob);
  const datePart = timestamp.slice(0, 10);
  const filename = `lockvault-backup-${datePart}.json`;

  const link  = document.createElement('a');
  link.href   = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Revoke the object URL after a short delay
  setTimeout(() => URL.revokeObjectURL(url), 5_000);

  return filename;
}
