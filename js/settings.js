/**
 * js/settings.js — Application settings management
 *
 * Settings are stored inside the encrypted vault (settings object)
 * AND also in a tiny non-sensitive localStorage entry for pre-auth
 * preferences (theme, accent color).
 */

import { showToast } from './utils.js';

const LS_PREFS = 'lv_prefs'; // non-sensitive UI preferences

// ── Defaults ─────────────────────────────────────

export const DEFAULT_SETTINGS = {
  theme:         'dark',
  accent:        'indigo',
  autoLockMins:  5,
  clipboardSecs: 30,
  genLength:     16,
  genSymbols:    true,
};

// ── Load / Save ──────────────────────────────────

/** Load persisted UI preferences (theme & accent only — safe before unlock) */
export function loadPrefs() {
  try {
    const raw = localStorage.getItem(LS_PREFS);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Save non-sensitive UI preferences to localStorage */
export function savePrefs(prefs) {
  const safe = {
    theme:  prefs.theme  ?? 'dark',
    accent: prefs.accent ?? 'indigo',
  };
  localStorage.setItem(LS_PREFS, JSON.stringify(safe));
}

// ── Apply Theme ───────────────────────────────────

/** Apply the theme to <html> */
export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  updateThemeButtons(theme);
}

function updateThemeButtons(theme) {
  const darkBtn  = document.getElementById('theme-dark');
  const lightBtn = document.getElementById('theme-light');
  const sunIcon  = document.getElementById('icon-sun');
  const moonIcon = document.getElementById('icon-moon');

  darkBtn?.classList.toggle('active',  theme === 'dark');
  lightBtn?.classList.toggle('active', theme === 'light');
  sunIcon?.classList.toggle('hidden',  theme === 'dark');
  moonIcon?.classList.toggle('hidden', theme === 'light');
}

// ── Apply Accent ──────────────────────────────────

/** Apply the accent color to <html> */
export function applyAccent(accent) {
  document.documentElement.setAttribute('data-accent', accent);

  // Update active state on color buttons
  document.querySelectorAll('.accent-color-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === accent);
  });
}

// ── Settings UI Population ────────────────────────

/** Populate the settings modal with current settings values */
export function populateSettingsUI(settings) {
  const s = { ...DEFAULT_SETTINGS, ...settings };

  const autolockEl    = document.getElementById('settings-autolock');
  const clipboardEl   = document.getElementById('settings-clipboard');
  const genLengthEl   = document.getElementById('settings-gen-length');
  const genSymbolsEl  = document.getElementById('settings-gen-symbols');

  if (autolockEl)   autolockEl.value   = String(s.autoLockMins);
  if (clipboardEl)  clipboardEl.value  = String(s.clipboardSecs);
  if (genLengthEl)  genLengthEl.value  = String(s.genLength);
  if (genSymbolsEl) genSymbolsEl.checked = !!s.genSymbols;

  applyTheme(s.theme);
  applyAccent(s.accent);
}

/** Read settings values from the settings modal UI */
export function readSettingsUI() {
  const autoLockMins  = parseInt(document.getElementById('settings-autolock')?.value  ?? '5',  10);
  const clipboardSecs = parseInt(document.getElementById('settings-clipboard')?.value ?? '30', 10);
  const genLength     = parseInt(document.getElementById('settings-gen-length')?.value ?? '16', 10);
  const genSymbols    = !!document.getElementById('settings-gen-symbols')?.checked;
  const theme         = document.querySelector('.theme-btn.active')?.dataset.theme ?? 'dark';
  const accent        = document.querySelector('.accent-color-btn.active')?.dataset.color ?? 'indigo';

  return { autoLockMins, clipboardSecs, genLength, genSymbols, theme, accent };
}
