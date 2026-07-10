/**
 * js/generator.js — Secure password generator
 *
 * Uses crypto.getRandomValues() for all randomness.
 * Supports: uppercase, lowercase, numbers, symbols,
 *           exclude-similar, exclude-ambiguous, pronounceable mode.
 */

// ── Character Sets ───────────────────────────────

const CHARSET_UPPER   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CHARSET_LOWER   = 'abcdefghijklmnopqrstuvwxyz';
const CHARSET_NUMBERS = '0123456789';
const CHARSET_SYMBOLS = '!@#$%^&*()-_=+[]{}|;:,.<>?';

const SIMILAR_CHARS   = new Set([...'0Oo1lI']);
const AMBIGUOUS_CHARS = new Set([...'{}[]()/\\\'"`~,;:.<>|^']);

// Pronounceable mode: consonants and vowels
const VOWELS     = 'aeiouy';
const CONSONANTS = 'bcdfghjklmnpqrstvwxz';

// ── Secure Random Pick ───────────────────────────

/**
 * Select a cryptographically random index in [0, max)
 * Uses rejection sampling to avoid modulo bias.
 */
function secureRandIndex(max) {
  const limit = 256 - (256 % max);
  let value;
  const buf = new Uint8Array(1);
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

/** Pick a random character from a string */
function pick(charset) {
  return charset[secureRandIndex(charset.length)];
}

// ── Build Charset ────────────────────────────────

/**
 * Build the active charset from user options.
 * Guarantees at least one character type is selected.
 */
function buildCharset(opts) {
  let charset = '';

  if (opts.uppercase)  charset += CHARSET_UPPER;
  if (opts.lowercase)  charset += CHARSET_LOWER;
  if (opts.numbers)    charset += CHARSET_NUMBERS;
  if (opts.symbols)    charset += CHARSET_SYMBOLS;

  // Fallback if nothing selected
  if (!charset) charset = CHARSET_LOWER + CHARSET_NUMBERS;

  // Filter similar characters (0, O, o, l, I, 1)
  if (opts.excludeSimilar) {
    charset = [...charset].filter(c => !SIMILAR_CHARS.has(c)).join('');
  }

  // Filter ambiguous symbols
  if (opts.excludeAmbiguous) {
    charset = [...charset].filter(c => !AMBIGUOUS_CHARS.has(c)).join('');
  }

  return charset;
}

// ── Main Generator ───────────────────────────────

/**
 * @typedef {Object} GeneratorOptions
 * @property {number}  length
 * @property {boolean} uppercase
 * @property {boolean} lowercase
 * @property {boolean} numbers
 * @property {boolean} symbols
 * @property {boolean} excludeSimilar
 * @property {boolean} excludeAmbiguous
 * @property {boolean} pronounceable
 */

/**
 * Generate a cryptographically secure password.
 * @param {GeneratorOptions} opts
 * @returns {string}
 */
export function generatePassword(opts = {}) {
  const options = {
    length: 16,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeSimilar: false,
    excludeAmbiguous: false,
    pronounceable: false,
    ...opts,
  };

  const len = Math.min(Math.max(options.length, 8), 128);

  if (options.pronounceable) {
    return generatePronounceable(options, len);
  }

  const charset = buildCharset(options);
  if (!charset) return '';

  // Ensure at least one character of each required type appears
  const requiredChars = [];
  if (options.uppercase && CHARSET_UPPER.length > 0) {
    const filtered = filterCharset(CHARSET_UPPER, options);
    if (filtered) requiredChars.push(pick(filtered));
  }
  if (options.lowercase && CHARSET_LOWER.length > 0) {
    const filtered = filterCharset(CHARSET_LOWER, options);
    if (filtered) requiredChars.push(pick(filtered));
  }
  if (options.numbers && CHARSET_NUMBERS.length > 0) {
    const filtered = filterCharset(CHARSET_NUMBERS, options);
    if (filtered) requiredChars.push(pick(filtered));
  }
  if (options.symbols && CHARSET_SYMBOLS.length > 0) {
    const filtered = filterCharset(CHARSET_SYMBOLS, options);
    if (filtered) requiredChars.push(pick(filtered));
  }

  // Fill the rest randomly from the full charset
  const password = [...requiredChars];
  while (password.length < len) {
    password.push(pick(charset));
  }

  // Shuffle the password array (Fisher-Yates with secure random)
  return secureShuffle(password).join('');
}

function filterCharset(charset, options) {
  let filtered = charset;
  if (options.excludeSimilar)  filtered = [...filtered].filter(c => !SIMILAR_CHARS.has(c)).join('');
  if (options.excludeAmbiguous) filtered = [...filtered].filter(c => !AMBIGUOUS_CHARS.has(c)).join('');
  return filtered || null;
}

/**
 * Fisher-Yates shuffle using secure random
 */
function secureShuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = secureRandIndex(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Pronounceable Mode ───────────────────────────

function generatePronounceable(options, len) {
  // Build filtered vowel/consonant sets
  const v = options.excludeSimilar ? VOWELS.replace(/[0Oo1lI]/g, '') : VOWELS;
  const c = options.excludeSimilar ? CONSONANTS.replace(/[0Oo1lI]/g, '') : CONSONANTS;

  const result = [];
  let useConsonant = Math.random() < 0.5; // random start

  while (result.length < len) {
    const src = useConsonant ? c : v;
    let ch = pick(src);

    // Randomly capitalize some consonants
    if (options.uppercase && useConsonant && secureRandIndex(4) === 0) {
      ch = ch.toUpperCase();
    }

    result.push(ch);
    useConsonant = !useConsonant;

    // Occasionally insert a digit or symbol
    if (options.numbers && result.length < len && secureRandIndex(6) === 0) {
      const filtered = filterCharset(CHARSET_NUMBERS, options) || CHARSET_NUMBERS;
      result.push(pick(filtered));
    }
    if (options.symbols && result.length < len && secureRandIndex(10) === 0) {
      const filtered = filterCharset(CHARSET_SYMBOLS, options) || CHARSET_SYMBOLS;
      result.push(pick(filtered));
    }
  }

  return result.slice(0, len).join('');
}

// ── Entropy Calculation ──────────────────────────

/**
 * Calculate password entropy in bits.
 * Entropy = log2(charsetSize ^ length) = length * log2(charsetSize)
 * @param {string} password
 * @param {GeneratorOptions} opts
 * @returns {number} bits of entropy
 */
export function calculateEntropy(password, opts = {}) {
  const charset = buildCharset(opts);
  const size    = charset.length || 26;
  return Math.round(password.length * Math.log2(size));
}

// ── Strength Analysis ────────────────────────────

/**
 * Measure password strength using heuristics similar to zxcvbn.
 * @param {string} password
 * @returns {{ score: 0|1|2|3|4, label: string, color: string, pct: number }}
 */
export function measureStrength(password) {
  if (!password) return { score: 0, label: 'Enter a password', color: '', pct: 0 };

  let score = 0;

  const len = password.length;
  const hasUpper  = /[A-Z]/.test(password);
  const hasLower  = /[a-z]/.test(password);
  const hasDigit  = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  // Length scoring
  if (len >= 8)  score++;
  if (len >= 12) score++;
  if (len >= 16) score++;
  if (len >= 20) score++;

  // Character variety
  const variety = [hasUpper, hasLower, hasDigit, hasSymbol].filter(Boolean).length;
  if (variety >= 3) score++;
  if (variety === 4) score++;

  // Penalty for common patterns
  if (/^[a-z]+$/.test(password) || /^[0-9]+$/.test(password)) score = Math.max(0, score - 2);
  if (/(.)\1{2,}/.test(password)) score = Math.max(0, score - 1); // repeated chars
  if (/^(123|abc|qwerty|password|admin|letmein)/i.test(password)) score = 0;

  // Normalise to 0–4
  score = Math.min(4, Math.max(0, Math.round(score / 2)));

  const LEVELS = [
    { label: 'Very Weak',  color: 'var(--strength-very-weak)',  pct: 15  },
    { label: 'Weak',       color: 'var(--strength-weak)',       pct: 35  },
    { label: 'Fair',       color: 'var(--strength-fair)',       pct: 55  },
    { label: 'Strong',     color: 'var(--strength-strong)',     pct: 80  },
    { label: 'Very Strong',color: 'var(--strength-very-strong)',pct: 100 },
  ];

  return { score, ...LEVELS[score] };
}

/** CSS class name for a strength score */
export function strengthClass(score) {
  return ['very-weak', 'weak', 'fair', 'strong', 'very-strong'][score] ?? 'very-weak';
}
