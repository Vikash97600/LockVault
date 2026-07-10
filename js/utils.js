/**
 * js/utils.js — Shared utilities
 *
 * Provides: date formatting, clipboard, UUID, debounce,
 *           toast notifications, favicon fetching.
 */

// ── Date / Time ──────────────────────────────────

const DATE_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric'
});

const DATETIME_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric',
  hour: '2-digit', minute: '2-digit'
});

/** Format a timestamp to a readable date string */
export function formatDate(ts) {
  if (!ts) return '—';
  return DATE_FMT.format(new Date(ts));
}

/** Format a timestamp to a readable date + time string */
export function formatDateTime(ts) {
  if (!ts) return '—';
  return DATETIME_FMT.format(new Date(ts));
}

/** Return a human-readable "time ago" string */
export function timeAgo(ts) {
  if (!ts) return '—';
  const diff = Date.now() - new Date(ts).getTime();
  const minutes = Math.floor(diff / 60_000);
  const hours   = Math.floor(diff / 3_600_000);
  const days    = Math.floor(diff / 86_400_000);
  const months  = Math.floor(days / 30);
  const years   = Math.floor(days / 365);

  if (minutes < 1)  return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours   < 24) return `${hours}h ago`;
  if (days    < 30) return `${days}d ago`;
  if (months  < 12) return `${months}mo ago`;
  return `${years}y ago`;
}

/** Get greeting based on current hour */
export function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning!';
  if (h < 17) return 'Good afternoon!';
  return 'Good evening!';
}

// ── UUID ─────────────────────────────────────────

/** Generate a cryptographically random UUID v4 */
export function uuid() {
  return crypto.randomUUID();
}

// ── Debounce ─────────────────────────────────────

/** Debounce a function call */
export function debounce(fn, ms = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ── Clipboard ────────────────────────────────────

let _clipboardTimer = null;
let _clipboardEl    = null;

/**
 * Copy text to clipboard and optionally auto-clear after `seconds`.
 * @param {string} text
 * @param {number} clearAfterSeconds — 0 to disable auto-clear
 */
export async function copyToClipboard(text, clearAfterSeconds = 30) {
  await navigator.clipboard.writeText(text);

  if (clearAfterSeconds <= 0) return;

  // Show countdown badge
  _clipboardEl = document.getElementById('clipboard-countdown');
  const timerEl = document.getElementById('clipboard-timer');

  if (!_clipboardEl) return;

  clearClipboardCountdown(); // reset any existing timer

  let remaining = clearAfterSeconds;
  timerEl.textContent = remaining;
  _clipboardEl.classList.remove('hidden');

  _clipboardTimer = setInterval(async () => {
    remaining--;
    if (timerEl) timerEl.textContent = remaining;

    if (remaining <= 0) {
      clearClipboardCountdown();
      // Clear clipboard if user hasn't replaced contents
      try {
        const current = await navigator.clipboard.readText();
        if (current === text) {
          await navigator.clipboard.writeText('');
        }
      } catch {
        // Clipboard read may be blocked; attempt write clear anyway
        try { await navigator.clipboard.writeText(''); } catch { /* noop */ }
      }
    }
  }, 1_000);
}

/** Cancel the clipboard countdown and hide the badge */
export function clearClipboardCountdown() {
  if (_clipboardTimer) {
    clearInterval(_clipboardTimer);
    _clipboardTimer = null;
  }
  if (_clipboardEl) {
    _clipboardEl.classList.add('hidden');
  }
}

// ── Toast Notifications ──────────────────────────

const ICONS = {
  success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
};

/**
 * Display a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'warning'|'info'} type
 * @param {number} duration — ms before auto-dismiss
 */
export function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `${ICONS[type] ?? ICONS.info}<span>${message}</span>`;
  container.appendChild(toast);

  const remove = () => {
    toast.classList.add('toast-out');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  };

  const t = setTimeout(remove, duration);
  toast.addEventListener('click', () => { clearTimeout(t); remove(); });
}

// ── Favicon ──────────────────────────────────────

/**
 * Build a favicon URL via Google's public favicon service.
 * Falls back to a blank URL so the img onerror can show initials.
 * @param {string} url — full website URL
 * @returns {string}
 */
export function getFaviconUrl(url) {
  try {
    const { hostname } = new URL(url.startsWith('http') ? url : `https://${url}`);
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
  } catch {
    return '';
  }
}

/**
 * Get the first letter of a website name for use as a logo placeholder.
 * @param {string} name
 * @returns {string}
 */
export function getInitial(name) {
  return (name || '?').charAt(0).toUpperCase();
}

// ── Category Colors ──────────────────────────────

const CATEGORY_COLORS = {
  Social:        'var(--cat-social)',
  Banking:       'var(--cat-banking)',
  Education:     'var(--cat-education)',
  Shopping:      'var(--cat-shopping)',
  Work:          'var(--cat-work)',
  Entertainment: 'var(--cat-entertainment)',
  Crypto:        'var(--cat-crypto)',
  Cloud:         'var(--cat-cloud)',
  Gaming:        'var(--cat-gaming)',
  Personal:      'var(--cat-personal)',
  Office:        'var(--cat-office)',
  Other:         'var(--cat-other)',
};

export function getCategoryColor(category) {
  return CATEGORY_COLORS[category] ?? CATEGORY_COLORS['Other'];
}

// ── Confirmation Dialog ───────────────────────────

/**
 * Show a modal confirmation dialog.
 * @param {string} title
 * @param {string} desc
 * @param {'danger'|'warning'} type
 * @returns {Promise<boolean>} — resolves true if confirmed, false if cancelled
 */
export function confirmDialog(title, desc, type = 'danger') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('modal-confirm');
    const titleEl = document.getElementById('confirm-title');
    const descEl  = document.getElementById('confirm-desc');
    const okBtn   = document.getElementById('confirm-ok');
    const cancelBtn = document.getElementById('confirm-cancel');
    const iconWrapper = document.getElementById('confirm-icon-wrapper');

    titleEl.textContent = title;
    descEl.textContent  = desc;

    const iconSvg = type === 'danger'
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="var(--color-danger)" stroke-width="2" style="width:48px;height:48px;"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="var(--color-warning)" stroke-width="2" style="width:48px;height:48px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

    iconWrapper.innerHTML = iconSvg;

    okBtn.className = type === 'danger' ? 'btn btn-danger' : 'btn btn-primary';

    overlay.classList.remove('hidden');

    const cleanup = (result) => {
      overlay.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onOverlay);
      resolve(result);
    };

    const onOk     = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onOverlay = (e) => { if (e.target === overlay) cleanup(false); };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onOverlay);
  });
}
