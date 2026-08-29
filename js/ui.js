/**
 * js/ui.js — DOM rendering & UI helpers
 *
 * Renders password cards, dashboard stats, health view,
 * strength meters, sidebar categories, and skeleton loaders.
 * Never imports from auth.js to avoid circular dependencies —
 * receives data through function parameters.
 */

import { measureStrength, strengthClass, calculateEntropy } from './generator.js';
import { formatDate, timeAgo, getFaviconUrl, getInitial, getCategoryColor } from './utils.js';
import { getExpiryStatus, filterExpired } from './search.js';

// ── Strength Meter Update ────────────────────────

/**
 * Update a strength meter in the DOM.
 * @param {string} fillId  — element ID of the fill bar
 * @param {string} labelId — element ID of the label span
 * @param {string} password
 */
export function updateStrengthMeter(fillId, labelId, password) {
  const fill  = document.getElementById(fillId);
  const label = document.getElementById(labelId);
  if (!fill || !label) return;

  const { pct, label: text, color } = measureStrength(password);
  fill.style.width           = `${pct}%`;
  fill.style.backgroundColor = color;
  label.textContent          = text;
  label.style.color          = color || '';
}

// ── Password Card ─────────────────────────────────

/**
 * Render a password card element.
 * @param {object}  entry
 * @param {boolean} listMode
 * @param {object}  handlers — { onCopy, onToggle, onEdit, onDelete, onFavorite, onOpen, onCopyUser }
 * @returns {HTMLElement}
 */
export function renderPasswordCard(entry, listMode = false, handlers = {}) {
  const { score, label: strengthLabel, color: strengthColor } = measureStrength(entry.password || '');
  const cls = strengthClass(score);

  const card = document.createElement('div');
  card.className = `password-card${listMode ? ' list-card' : ''}`;
  card.setAttribute('role', 'listitem');
  card.dataset.id = entry.id;

  const faviconUrl = entry.url ? getFaviconUrl(entry.url) : '';
  const initial    = getInitial(entry.website);
  const catColor   = getCategoryColor(entry.category);

  card.innerHTML = `
    <div class="card-header">
      <div class="card-logo">
        ${faviconUrl
          ? `<img src="${faviconUrl}" alt="${entry.website} logo" loading="lazy"
              onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" />
             <span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;font-size:1.1rem;font-weight:700;color:var(--accent)">${initial}</span>`
          : `<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;font-size:1.1rem;font-weight:700;color:var(--accent)">${initial}</span>`
        }
      </div>
      <div class="card-info">
        <div class="card-website" title="${escape(entry.website)}">${escape(entry.website)}</div>
        <div class="card-username" title="${escape(entry.username || entry.email || '')}">
          ${escape(entry.username || entry.email || '—')}
        </div>
        <div style="display:flex;align-items:center;gap:4px;margin-top:2px">
          ${!listMode ? `<span class="card-category" style="color:${catColor};background:${catColor}22">${entry.category || 'Other'}</span>` : ''}
          ${(() => {
            const status = getExpiryStatus(entry);
            if (status.isExpired) return `<span class="badge" style="background:var(--color-danger-bg);color:var(--color-danger);font-size:10px;padding:1px 5px;border-radius:4px;font-weight:600">Expired</span>`;
            if (status.isExpiringSoon) return `<span class="badge" style="background:var(--color-warning-bg);color:var(--color-warning);font-size:10px;padding:1px 5px;border-radius:4px;font-weight:600">${status.daysRemaining}d left</span>`;
            return '';
          })()}
        </div>
      </div>
      <button class="card-action-btn${entry.favorite ? ' favorite-active' : ''}"
        data-action="favorite" aria-label="${entry.favorite ? 'Remove from favorites' : 'Add to favorites'}" title="Favorite">
        <svg viewBox="0 0 24 24" fill="${entry.favorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      </button>
    </div>

    ${!listMode ? `
    <div class="card-strength-bar">
      <div class="strength-bar"><div class="strength-fill" style="width:${measureStrength(entry.password||'').pct}%;background:${strengthColor}"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px">
        <span class="strength-badge ${cls}">${strengthLabel}</span>
        <span class="card-date">${timeAgo(entry.updatedAt || entry.createdAt)}</span>
      </div>
    </div>

    <div class="card-password-row">
      <span class="card-password-text" data-password="${escape(entry.password || '')}">••••••••••••</span>
      <button class="btn-icon card-action-btn" data-action="toggle-pw" aria-label="Show/hide password" title="Show password" style="width:28px;height:28px">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
        </svg>
      </button>
    </div>
    ` : ''}

    <div class="card-actions">
      <button class="card-action-btn" data-action="copy-user" aria-label="Copy username" title="Copy username">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
        ${!listMode ? '' : '<span>User</span>'}
      </button>
      <button class="card-action-btn" data-action="copy-pw" aria-label="Copy password" title="Copy password">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        ${!listMode ? '' : '<span>Copy</span>'}
      </button>
      ${entry.url ? `
      <button class="card-action-btn" data-action="open-url" aria-label="Open website" title="Open website">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
      </button>
      ` : ''}
      <button class="card-action-btn" data-action="edit" aria-label="Edit entry" title="Edit">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <button class="card-action-btn danger" data-action="delete" aria-label="Delete entry" title="Delete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
      </button>
    </div>

    ${!listMode ? `
    <div class="card-meta">
      <span class="card-date">${formatDate(entry.createdAt)}</span>
      ${entry.notes ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;color:var(--text-muted)" title="${escape(entry.notes)}" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>` : ''}
    </div>
    ` : ''}
  `;

  // Attach event listeners to action buttons
  card.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      if      (action === 'copy-pw')   handlers.onCopy?.('password', entry);
      else if (action === 'copy-user') handlers.onCopy?.('username', entry);
      else if (action === 'toggle-pw') toggleCardPassword(btn.closest('.card-password-row'), entry);
      else if (action === 'edit')      handlers.onEdit?.(entry);
      else if (action === 'delete')    handlers.onDelete?.(entry);
      else if (action === 'favorite')  handlers.onFavorite?.(entry);
      else if (action === 'open-url')  handlers.onOpen?.(entry);
    });
  });

  return card;
}

function toggleCardPassword(row, entry) {
  if (!row) return;
  const textEl = row.querySelector('.card-password-text');
  if (!textEl) return;
  const shown = textEl.classList.toggle('revealed');
  textEl.textContent = shown ? (entry.password || '') : '••••••••••••';
}

function escape(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

// ── Vault Grid Render ────────────────────────────

/**
 * Render all entries into a vault grid.
 * @param {HTMLElement} container
 * @param {object[]}    entries
 * @param {boolean}     listMode
 * @param {object}      handlers
 */
export function renderVaultGrid(container, entries, listMode = false, handlers = {}) {
  container.innerHTML = '';
  container.classList.toggle('list-view', listMode);

  if (entries.length === 0) return;

  const frag = document.createDocumentFragment();
  entries.forEach((entry, i) => {
    const card = renderPasswordCard(entry, listMode, handlers);
    card.style.animationDelay = `${i * 30}ms`;
    frag.appendChild(card);
  });
  container.appendChild(frag);
}

// ── Trash Grid Render ────────────────────────────

export function renderTrashCard(entry, handlers = {}) {
  const card = document.createElement('div');
  card.className = 'password-card list-card';
  card.setAttribute('role', 'listitem');
  card.dataset.id = entry.id;

  const faviconUrl = entry.url ? getFaviconUrl(entry.url) : '';
  const initial    = getInitial(entry.website);

  card.innerHTML = `
    <div class="card-header">
      <div class="card-logo">
        ${faviconUrl
          ? `<img src="${faviconUrl}" alt="${escape(entry.website)} logo" loading="lazy"
              onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" />
             <span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;font-size:1.1rem;font-weight:700;color:var(--accent)">${initial}</span>`
          : `<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;font-size:1.1rem;font-weight:700;color:var(--accent)">${initial}</span>`
        }
      </div>
      <div class="card-info">
        <div class="card-website" title="${escape(entry.website)}">${escape(entry.website)}</div>
        <div class="card-username" title="${escape(entry.username || entry.email || '')}">
          ${escape(entry.username || entry.email || '—')}
        </div>
      </div>
    </div>

    <div class="card-actions" style="margin-left:auto">
      <button class="btn btn-secondary" style="height:32px;font-size:var(--text-xs);padding:0 var(--space-3)" data-action="restore" aria-label="Restore password">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.51"/></svg>
        <span>Restore</span>
      </button>
      <button class="btn btn-danger" style="height:32px;font-size:var(--text-xs);padding:0 var(--space-3)" data-action="delete-perm" aria-label="Delete permanently">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
        <span>Delete</span>
      </button>
    </div>

    <div class="card-meta">
      <span class="card-date">Deleted ${timeAgo(entry.deletedAt)}</span>
    </div>
  `;

  card.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      if (action === 'restore') handlers.onRestore?.(entry);
      else if (action === 'delete-perm') handlers.onDeletePerm?.(entry);
    });
  });

  return card;
}

export function renderTrashGrid(container, entries, handlers = {}) {
  container.innerHTML = '';
  if (entries.length === 0) return;

  const frag = document.createDocumentFragment();
  entries.forEach((entry, i) => {
    const card = renderTrashCard(entry, handlers);
    card.style.animationDelay = `${i * 30}ms`;
    frag.appendChild(card);
  });
  container.appendChild(frag);
}

// ── Password History Render ─────────────────────

export function renderPasswordHistory(container, history = [], onAction) {
  container.innerHTML = '';
  if (!history || history.length === 0) {
    container.innerHTML = `<p style="font-size:var(--text-xs);color:var(--text-muted);padding:var(--space-2) 0">No password history yet.</p>`;
    return;
  }

  history.forEach((item) => {
    const el = document.createElement('div');
    el.className = 'history-item';
    el.innerHTML = `
      <div class="history-info">
        <div class="history-password-row">
          <span class="history-password">••••••••••••</span>
          <button type="button" class="btn-icon" data-action="toggle-history-pw" style="width:24px;height:24px" title="Show password">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <span class="history-date">Changed ${timeAgo(item.changedAt)}</span>
      </div>
      <div class="history-actions">
        <button type="button" class="btn btn-ghost" style="height:28px;font-size:var(--text-xs);padding:0 var(--space-2)" data-action="copy-history-pw">Copy</button>
        <button type="button" class="btn btn-secondary" style="height:28px;font-size:var(--text-xs);padding:0 var(--space-2)" data-action="restore-history-pw">Restore</button>
      </div>
    `;

    const pwTextEl = el.querySelector('.history-password');
    let revealed = false;

    el.querySelector('[data-action="toggle-history-pw"]')?.addEventListener('click', () => {
      revealed = !revealed;
      pwTextEl.textContent = revealed ? item.password : '••••••••••••';
    });

    el.querySelector('[data-action="copy-history-pw"]')?.addEventListener('click', () => {
      onAction?.('copy', item.password);
    });

    el.querySelector('[data-action="restore-history-pw"]')?.addEventListener('click', () => {
      onAction?.('restore', item.password);
    });

    container.appendChild(el);
  });
}

// ── Dashboard Stats ──────────────────────────────

/**
 * Update all dashboard stat counters and the security score ring.
 * @param {object[]} entries
 */
export function updateDashboardStats(entries) {
  const total     = entries.length;
  const weak      = entries.filter(e => (e.strength?.score ?? measureStrength(e.password || '').score) <= 1).length;
  const strong    = entries.filter(e => (e.strength?.score ?? measureStrength(e.password || '').score) >= 3).length;
  const favorites = entries.filter(e => e.favorite).length;
  const expiredEntries = filterExpired(entries);
  const expired   = expiredEntries.length;

  // Detect duplicates (same password across multiple entries)
  const pwCounts = {};
  entries.forEach(e => { if (e.password) pwCounts[e.password] = (pwCounts[e.password] || 0) + 1; });
  const duplicates = Object.values(pwCounts).filter(c => c > 1).reduce((s, c) => s + c, 0);

  setText('stat-total',     total);
  setText('stat-weak',      weak);
  setText('stat-strong',    strong);
  setText('stat-favorites', favorites);
  setText('stat-duplicate', duplicates);
  setText('stat-expired',   expired);

  // Expiry Alert Banner
  const bannerEl = document.getElementById('dashboard-expiry-banner');
  const bannerTextEl = document.getElementById('dashboard-expiry-banner-text');
  if (bannerEl && bannerTextEl) {
    if (expired > 0) {
      bannerEl.classList.remove('hidden');
      bannerTextEl.textContent = `Attention: ${expired} password${expired !== 1 ? 's have' : ' has'} expired or are expiring soon.`;
    } else {
      bannerEl.classList.add('hidden');
    }
  }

  // Sidebar count
  setText('sidebar-count', total);

  // Security score
  const score = computeSecurityScore(entries, weak, duplicates);
  updateScoreRing(score);
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function computeSecurityScore(entries, weakCount, dupCount) {
  if (entries.length === 0) return null;

  let score = 100;

  // Deduct for weak passwords
  const weakPct = (weakCount / entries.length) * 100;
  score -= Math.round(weakPct * 0.5);

  // Deduct for duplicates
  const dupPct = (dupCount / entries.length) * 100;
  score -= Math.round(dupPct * 0.3);

  // Deduct for old passwords (>6 months)
  const sixMonthsAgo = Date.now() - 180 * 86_400_000;
  const oldCount = entries.filter(e => new Date(e.updatedAt || e.createdAt) < sixMonthsAgo).length;
  const oldPct = (oldCount / entries.length) * 100;
  score -= Math.round(oldPct * 0.2);

  return Math.max(0, Math.min(100, Math.round(score)));
}

function updateScoreRing(score) {
  const circumference = 314; // 2π × r = 2π × 50

  ['score-ring-fill', 'health-score-ring'].forEach(id => {
    const ring = document.getElementById(id);
    if (ring) {
      const offset = score === null ? circumference : circumference - (score / 100) * circumference;
      ring.style.strokeDashoffset = offset;
      ring.style.stroke = scoreToColor(score);
    }
  });

  ['security-score-value', 'health-score-value'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = score === null ? '—' : score;
  });

  // Score label
  const labelEl = document.getElementById('score-label');
  const descEl  = document.getElementById('score-description');
  if (score === null) {
    if (labelEl) labelEl.textContent = 'No passwords yet';
    if (descEl)  descEl.textContent  = 'Add passwords to see your security score.';
  } else {
    const level = score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Needs Work';
    if (labelEl) labelEl.textContent = level;
    if (descEl)  descEl.textContent  = scoreDescription(score);
  }
}

function scoreToColor(score) {
  if (score === null) return 'var(--bg-hover)';
  if (score >= 80) return 'var(--color-success)';
  if (score >= 60) return 'var(--accent)';
  if (score >= 40) return 'var(--color-warning)';
  return 'var(--color-danger)';
}

function scoreDescription(score) {
  if (score >= 90) return 'Your passwords are excellent. Keep it up!';
  if (score >= 80) return 'Great job! Just a few improvements possible.';
  if (score >= 60) return 'Not bad, but some passwords need attention.';
  if (score >= 40) return 'Several issues detected. Visit Health to fix them.';
  return 'Critical issues found. Please update your weak passwords.';
}

// ── Health Dashboard ─────────────────────────────

/**
 * Render the health analysis view.
 * @param {object[]} entries
 * @param {Function} onEdit — callback to open edit modal
 */
export function renderHealthView(entries, onEdit) {
  const sixMonthsAgo = Date.now() - 180 * 86_400_000;

  const weak       = entries.filter(e => (measureStrength(e.password || '').score) <= 1);
  const oldEntries = entries.filter(e => new Date(e.updatedAt || e.createdAt) < sixMonthsAgo);
  const expired    = filterExpired(entries);

  // Find duplicates
  const pwMap = {};
  entries.forEach(e => {
    if (!e.password) return;
    if (!pwMap[e.password]) pwMap[e.password] = [];
    pwMap[e.password].push(e);
  });
  const dups = Object.values(pwMap).filter(arr => arr.length > 1).flat();

  setText('health-weak-count',    weak.length);
  setText('health-dup-count',     dups.length);
  setText('health-expired-count', expired.length);
  setText('health-old-count',     oldEntries.length);

  renderHealthList('health-weak-list',    weak,       'Strengthen', onEdit);
  renderHealthList('health-dup-list',     dups,       'Change',     onEdit);
  renderHealthList('health-expired-list', expired,    'Renew',      onEdit);
  renderHealthList('health-old-list',     oldEntries, 'Update',     onEdit);

  // Health issues summary
  const summaryEl = document.getElementById('health-issues-summary');
  if (summaryEl) {
    summaryEl.innerHTML = [
      { label: `${weak.length} weak`,       cls: 'danger'  },
      { label: `${expired.length} expired`, cls: 'danger'  },
      { label: `${dups.length} duplicates`, cls: 'warning' },
      { label: `${oldEntries.length} old`,  cls: 'info'    },
    ].map(({ label, cls }) => `
      <div class="health-issue-item ${cls}">
        <span>${label}</span>
      </div>
    `).join('');
  }
}

function renderHealthList(containerId, entries, actionLabel, onEdit) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  if (entries.length === 0) {
    container.innerHTML = `<p style="font-size:var(--text-sm);color:var(--text-muted);padding:var(--space-3)">None — all good! ✓</p>`;
    return;
  }

  entries.forEach(entry => {
    const el = document.createElement('button');
    el.className = 'health-entry';
    el.setAttribute('aria-label', `${actionLabel} password for ${entry.website}`);
    el.innerHTML = `
      <div class="health-entry-logo">${getInitial(entry.website)}</div>
      <div class="health-entry-info">
        <div class="health-entry-name">${entry.website || '—'}</div>
        <div class="health-entry-sub">${entry.username || entry.email || ''}</div>
      </div>
      <span class="health-entry-action">${actionLabel}</span>
    `;
    el.addEventListener('click', () => onEdit?.(entry));
    container.appendChild(el);
  });
}

// ── Recent Passwords List ────────────────────────

export function renderRecentList(entries, onClick) {
  const container = document.getElementById('recent-passwords');
  if (!container) return;
  container.innerHTML = '';

  const recent = [...entries]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = `<p style="font-size:var(--text-sm);color:var(--text-muted)">No passwords yet. Add one to get started.</p>`;
    return;
  }

  recent.forEach(entry => {
    const el = document.createElement('button');
    el.className = 'recent-entry';
    const faviconUrl = entry.url ? getFaviconUrl(entry.url) : '';
    const initial    = getInitial(entry.website);

    el.innerHTML = `
      <div class="recent-entry-logo">
        ${faviconUrl
          ? `<img src="${faviconUrl}" alt="" loading="lazy" onerror="this.outerHTML='<span>${initial}</span>'" />`
          : `<span>${initial}</span>`}
      </div>
      <div class="recent-entry-info">
        <div class="recent-entry-name">${entry.website || '—'}</div>
        <div class="recent-entry-username">${entry.username || entry.email || '—'}</div>
      </div>
      <span class="recent-entry-date">${timeAgo(entry.createdAt)}</span>
    `;

    el.addEventListener('click', () => onClick?.(entry));
    container.appendChild(el);
  });
}

// ── Sidebar Categories ────────────────────────────

export function renderSidebarCategories(entries, onFilter) {
  const container = document.getElementById('sidebar-categories-list');
  if (!container) return;
  container.innerHTML = '';

  // Gather categories from entries
  const catMap = {};
  entries.forEach(e => {
    const cat = e.category || 'Other';
    catMap[cat] = (catMap[cat] || 0) + 1;
  });

  const allBtn = document.createElement('button');
  allBtn.className = 'category-pill active';
  allBtn.setAttribute('aria-label', 'Show all categories');
  allBtn.innerHTML = `<span class="category-dot" style="background:var(--accent)"></span>All<span class="category-count">${entries.length}</span>`;
  allBtn.addEventListener('click', () => {
    setActivePill(allBtn, container);
    onFilter?.('all');
  });
  container.appendChild(allBtn);

  Object.entries(catMap)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .forEach(([cat, count]) => {
      const btn = document.createElement('button');
      btn.className = 'category-pill';
      btn.setAttribute('aria-label', `Filter by ${cat}`);
      const color = getCategoryColor(cat);
      btn.innerHTML = `<span class="category-dot" style="background:${color}"></span>${cat}<span class="category-count">${count}</span>`;
      btn.addEventListener('click', () => {
        setActivePill(btn, container);
        onFilter?.(cat);
      });
      container.appendChild(btn);
    });

  // Also update the vault filter <select>
  const filterSelect = document.getElementById('vault-filter-category');
  if (filterSelect) {
    const cur = filterSelect.value;
    filterSelect.innerHTML = '<option value="all">All Categories</option>';
    Object.keys(catMap).sort().forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      filterSelect.appendChild(opt);
    });
    filterSelect.value = cur;
  }
}

function setActivePill(active, container) {
  container.querySelectorAll('.category-pill').forEach(p => p.classList.remove('active'));
  active.classList.add('active');
}

// ── View Switching ────────────────────────────────

/**
 * Switch the active main view and sidebar nav item.
 * @param {string} viewName — 'dashboard' | 'vault' | 'favorites' | 'health' | 'generator'
 */
export function switchView(viewName) {
  // Hide all views
  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active');
    v.hidden = true;
  });

  // Show target view
  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.classList.add('active');
    target.hidden = false;
  }

  // Update sidebar nav active state
  document.querySelectorAll('.sidebar-item').forEach(item => {
    const active = item.dataset.view === viewName;
    item.classList.toggle('active', active);
    item.setAttribute('aria-current', active ? 'page' : 'false');
  });

  // Show/hide FAB (not on generator or dashboard)
  const fab = document.getElementById('btn-fab-add');
  if (fab) {
    const showFab = ['vault', 'favorites', 'dashboard'].includes(viewName);
    fab.classList.toggle('hidden', !showFab);
  }
}

// ── Generator UI ──────────────────────────────────

/**
 * Update the generator output display.
 * @param {string} password
 * @param {object} opts — generator options
 */
export function updateGeneratorOutput(password, opts) {
  const outputEl  = document.getElementById('gen-password-output');
  const fillEl    = document.getElementById('gen-strength-fill');
  const labelEl   = document.getElementById('gen-strength-label');
  const entropyEl = document.getElementById('gen-entropy-label');

  if (outputEl) outputEl.textContent = password;

  if (password) {
    const { pct, label, color } = measureStrength(password);
    if (fillEl)  { fillEl.style.width = `${pct}%`; fillEl.style.backgroundColor = color; }
    if (labelEl) { labelEl.textContent = label; labelEl.style.color = color || ''; }

    const bits = calculateEntropy(password, opts);
    if (entropyEl) entropyEl.textContent = `${bits} bits`;
  } else {
    if (fillEl)  fillEl.style.width = '0';
    if (labelEl) labelEl.textContent = '—';
    if (entropyEl) entropyEl.textContent = '—';
  }
}

// ── Backup date display ───────────────────────────

export function updateBackupDate(ts) {
  const el = document.getElementById('stat-backup');
  if (el) el.textContent = ts ? new Date(ts).toLocaleDateString() : 'Never';
}

// ── Score breakdown ───────────────────────────────

export function renderScoreBreakdown(entries) {
  const el = document.getElementById('score-breakdown');
  if (!el) return;

  if (entries.length === 0) { el.innerHTML = ''; return; }

  const weakCount  = entries.filter(e => measureStrength(e.password || '').score <= 1).length;
  const pwCounts   = {};
  entries.forEach(e => { if (e.password) pwCounts[e.password] = (pwCounts[e.password] || 0) + 1; });
  const dupCount   = Object.values(pwCounts).filter(c => c > 1).reduce((s, c) => s + c, 0);
  const sixMonths  = Date.now() - 180 * 86_400_000;
  const oldCount   = entries.filter(e => new Date(e.updatedAt || e.createdAt) < sixMonths).length;

  const items = [
    { label: `${entries.length - weakCount} / ${entries.length} passwords are strong`, cls: weakCount === 0 ? 'ok' : weakCount < 3 ? 'warn' : 'bad',
      icon: weakCount === 0 ? checkIcon() : warnIcon() },
    { label: dupCount === 0 ? 'No duplicate passwords' : `${dupCount} duplicate passwords`, cls: dupCount === 0 ? 'ok' : 'bad',
      icon: dupCount === 0 ? checkIcon() : warnIcon() },
    { label: oldCount === 0 ? 'All passwords are recent' : `${oldCount} passwords need updating`, cls: oldCount === 0 ? 'ok' : 'warn',
      icon: oldCount === 0 ? checkIcon() : infoIcon() },
  ];

  el.innerHTML = items.map(({ label, cls, icon }) =>
    `<div class="score-breakdown-item ${cls}">${icon}<span>${label}</span></div>`
  ).join('');
}

const checkIcon = () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
const warnIcon  = () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>`;
const infoIcon  = () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
