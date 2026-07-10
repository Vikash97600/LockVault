/**
 * js/validation.js — Input validation helpers
 */

// ── Field validators ─────────────────────────────

/** True if the string is non-empty */
export function isRequired(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/** True if the string is a valid URL (http/https) */
export function isValidURL(value) {
  if (!value) return true; // optional field
  try {
    const url = new URL(value.startsWith('http') ? value : `https://${value}`);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** True if the string is a valid email address */
export function isValidEmail(value) {
  if (!value) return true; // optional field
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** True if password meets minimum requirements */
export function isValidPassword(value) {
  return typeof value === 'string' && value.length >= 4;
}

/** True if the two passwords match */
export function passwordsMatch(a, b) {
  return a === b;
}

// ── Add/Edit form validation ─────────────────────

/**
 * Validate the Add/Edit password form.
 * @param {object} data
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateEntryForm(data) {
  const errors = [];

  if (!isRequired(data.website)) {
    errors.push('Website name is required.');
  }

  if (data.url && !isValidURL(data.url)) {
    errors.push('Website URL is not valid (use https://…).');
  }

  if (!isRequired(data.username)) {
    errors.push('Username is required.');
  }

  if (!isValidEmail(data.email)) {
    errors.push('Email address is not valid.');
  }

  if (!isValidPassword(data.password)) {
    errors.push('Password must be at least 4 characters.');
  }

  if (data.confirmPassword && !passwordsMatch(data.password, data.confirmPassword)) {
    errors.push('Passwords do not match.');
  }

  return { valid: errors.length === 0, errors };
}

// ── Setup form validation ────────────────────────

/**
 * Validate the master password setup form.
 * @param {string} password
 * @param {string} confirm
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSetupForm(password, confirm) {
  const errors = [];

  if (!password || password.length < 8) {
    errors.push('Master password must be at least 8 characters.');
  }

  if (!passwordsMatch(password, confirm)) {
    errors.push('Passwords do not match.');
  }

  return { valid: errors.length === 0, errors };
}

// ── Duplicate detection ──────────────────────────

/**
 * Check if a plaintext password already exists in entries.
 * @param {string}   password — plaintext password to check
 * @param {object[]} entries  — vault entries (each has a plaintext `password` field in memory)
 * @param {string}   [excludeId] — skip this entry (for edits)
 * @returns {boolean}
 */
export function isDuplicatePassword(password, entries, excludeId = null) {
  return entries.some(
    (e) => e.id !== excludeId && e.password === password
  );
}
