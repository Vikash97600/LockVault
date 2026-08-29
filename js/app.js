/**
 * js/app.js — Application entry point & event orchestration
 *
 * Imports all modules and wires together:
 *  - Auth screens (setup / login)
 *  - Main app (vault CRUD, search, health, generator)
 *  - Settings
 *  - Export / Import
 *  - Auto-lock
 *  - Keyboard shortcuts
 */

import {
  setupVault, unlockVault, lockVault,
  persistVault, getVaultData, setVaultData,
  isUnlocked, startAutoLock,
  setAutoLockCallback, resetActivityTimer,
  resetVault, changeMasterPassword,
  setupPin, unlockVaultWithPin, disablePin,
  setupBiometric, unlockVaultWithBiometric, disableBiometric,
} from './auth.js';

import {
  vaultExists, loadMeta, saveMeta, saveVault, loadVault,
} from './storage.js';

import { generatePassword, measureStrength, calculateEntropy } from './generator.js';

import { filterEntries, sortEntries, filterFavorites } from './search.js';

import { validateEntryForm, validateSetupForm, isDuplicatePassword } from './validation.js';

import { exportVault } from './export.js';
import { parseImportFile } from './import.js';

import {
  loadPrefs, savePrefs, applyTheme, applyAccent,
  populateSettingsUI, readSettingsUI, DEFAULT_SETTINGS,
} from './settings.js';

import {
  showToast, copyToClipboard, confirmDialog,
  uuid, debounce, getGreeting, getCategoryColor,
} from './utils.js';

import {
  updateStrengthMeter, renderVaultGrid, updateDashboardStats,
  renderHealthView, renderRecentList, renderSidebarCategories,
  switchView, updateGeneratorOutput, updateBackupDate,
  renderScoreBreakdown, renderTrashGrid, renderPasswordHistory,
} from './ui.js';

import { base64ToBuffer as b64buf, deriveKey } from './crypto.js';

// ── App State ─────────────────────────────────────

const state = {
  currentView:     'dashboard',
  vaultLayout:     'grid',   // 'grid' | 'list'
  searchQuery:     '',
  sortBy:          'newest',
  filterCategory:  'all',
  editingEntryId:  null,     // null = add mode, string = edit mode
  genOptions: {
    length:           16,
    uppercase:        true,
    lowercase:        true,
    numbers:          true,
    symbols:          true,
    excludeSimilar:   false,
    excludeAmbiguous: false,
    pronounceable:    false,
  },
  settings: { ...DEFAULT_SETTINGS },
  clipboardSecs: 30,
};

// ── Bootstrap ─────────────────────────────────────

async function init() {
  // Apply saved theme / accent before anything renders
  const prefs = loadPrefs();
  applyTheme(prefs.theme);
  applyAccent(prefs.accent);
  state.settings = { ...DEFAULT_SETTINGS, ...prefs };

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').then((reg) => {
      reg.update();
    }).catch(() => {});
  }

  // Bind all events before showing screens
  bindAuthEvents();
  bindNavEvents();
  bindVaultEvents();
  bindGeneratorEvents();
  bindSettingsEvents();
  bindChangePasswordEvents();
  bindPinAndBioEvents();
  bindKeyboardShortcuts();
  bindActivityTracking();

  // Set auto-lock callback
  setAutoLockCallback(() => {
    showApp(false);
    showToast('Vault auto-locked due to inactivity.', 'warning');
  });

  // Determine first launch vs returning user
  const exists = await vaultExists();
  hideLoadingScreen();

  if (exists) {
    await showLoginScreen();
  } else {
    showSetupScreen();
  }
}

// ── Screen Management ────────────────────────────

function hideLoadingScreen() {
  const el = document.getElementById('loading-screen');
  if (!el) return;
  el.classList.add('fade-out');
  setTimeout(() => el.classList.add('hidden'), 500);
}

function showSetupScreen() {
  hide('auth-login-screen');
  hide('app');
  show('auth-setup-screen');
  document.getElementById('setup-password')?.focus();
}

async function showLoginScreen() {
  hide('auth-setup-screen');
  hide('app');

  // Show hint if one was saved
  const meta = await loadMeta();
  const hintEl = document.getElementById('login-hint');
  const hintText = document.getElementById('login-hint-text');
  if (meta?.hint && hintEl && hintText) {
    hintText.textContent = `Hint: ${meta.hint}`;
    hintEl.classList.remove('hidden');
  }

  // Configure Quick Unlock modes
  const hasPin = !!meta?.pinMeta?.enabled;
  const hasBio = !!meta?.bioMeta?.enabled;

  const loginModes = document.getElementById('login-modes');
  const tabPin = document.getElementById('login-tab-pin');
  const tabBio = document.getElementById('login-tab-bio');

  if (hasPin || hasBio) {
    loginModes?.classList.remove('hidden');
    tabPin?.classList.toggle('hidden', !hasPin);
    tabBio?.classList.toggle('hidden', !hasBio);

    if (hasPin) switchLoginMode('pin');
    else if (hasBio) switchLoginMode('bio');
    else switchLoginMode('pw');
  } else {
    loginModes?.classList.add('hidden');
    switchLoginMode('pw');
  }

  show('auth-login-screen');
}

function switchLoginMode(mode) {
  const groupPw = document.getElementById('login-pw-group');
  const groupPin = document.getElementById('login-pin-group');
  const groupBio = document.getElementById('login-bio-group');

  const tabPw = document.getElementById('login-tab-pw');
  const tabPin = document.getElementById('login-tab-pin');
  const tabBio = document.getElementById('login-tab-bio');

  const submitBtn = document.getElementById('login-submit');

  tabPw?.classList.toggle('active', mode === 'pw');
  tabPin?.classList.toggle('active', mode === 'pin');
  tabBio?.classList.toggle('active', mode === 'bio');

  groupPw?.classList.toggle('hidden', mode !== 'pw');
  groupPin?.classList.toggle('hidden', mode !== 'pin');
  groupBio?.classList.toggle('hidden', mode !== 'bio');

  if (mode === 'bio') {
    submitBtn?.classList.add('hidden');
  } else {
    submitBtn?.classList.remove('hidden');
  }

  if (mode === 'pin') {
    setTimeout(() => document.getElementById('login-pin-input')?.focus(), 100);
  } else if (mode === 'pw') {
    setTimeout(() => document.getElementById('login-password')?.focus(), 100);
  }
}

function showApp(unlock = true) {
  hide('auth-setup-screen');
  hide('auth-login-screen');
  show('app');
  document.getElementById('btn-fab-add').classList.remove('hidden');

  // Apply settings from vault
  const vault = getVaultData();
  if (vault?.settings) {
    state.settings  = { ...DEFAULT_SETTINGS, ...vault.settings };
    state.clipboardSecs = state.settings.clipboardSecs;
    populateSettingsUI(state.settings);
    savePrefs(state.settings);
    startAutoLock(state.settings.autoLockMins);
  }

  // Populate dashboard greeting
  const greetingEl = document.getElementById('dashboard-greeting');
  if (greetingEl) greetingEl.textContent = getGreeting();

  // Initial render
  refreshAllViews();
  switchView('dashboard');
}

// ── Refresh all views ────────────────────────────

function autoPurgeTrash(entries) {
  const thirtyDaysAgo = Date.now() - 30 * 86_400_000;
  let purged = false;
  const filtered = entries.filter(e => {
    if (!e.deletedAt) return true;
    const isOld = new Date(e.deletedAt).getTime() < thirtyDaysAgo;
    if (isOld) purged = true;
    return !isOld;
  });
  return { entries: filtered, purged };
}

function refreshAllViews() {
  const vault = getVaultData();
  if (!vault) return;

  let entries = vault.entries || [];

  // Auto-purge items in trash older than 30 days
  const purgeResult = autoPurgeTrash(entries);
  if (purgeResult.purged) {
    vault.entries = purgeResult.entries;
    setVaultData(vault);
    persistVault().catch(() => {});
    entries = vault.entries;
  }

  const activeEntries  = entries.filter(e => !e.deletedAt);
  const deletedEntries = entries.filter(e => !!e.deletedAt);

  // Dashboard
  updateDashboardStats(activeEntries);
  renderRecentList(activeEntries, (entry) => openEditModal(entry));
  renderScoreBreakdown(activeEntries);

  // Sidebar categories
  renderSidebarCategories(activeEntries, (cat) => {
    state.filterCategory = cat;
    refreshVaultView();
  });

  // Vault view
  refreshVaultView();

  // Favorites
  refreshFavoritesView();

  // Health
  renderHealthView(activeEntries, (entry) => openEditModal(entry));

  // Trash
  refreshTrashView();

  // Backup date
  loadMeta().then(meta => updateBackupDate(meta?.lastBackup));

  // Vault subtitle
  const subtitleEl = document.getElementById('vault-view-subtitle');
  if (subtitleEl) subtitleEl.textContent = `${activeEntries.length} password${activeEntries.length !== 1 ? 's' : ''} stored`;

  // Trash badge
  const trashCountEl = document.getElementById('sidebar-trash-count');
  if (trashCountEl) trashCountEl.textContent = deletedEntries.length;
}

function refreshVaultView() {
  const vault   = getVaultData();
  const allEntries = vault?.entries || [];
  const entries = allEntries.filter(e => !e.deletedAt);
  const handlers = getCardHandlers();

  const filtered = filterEntries(entries, state.searchQuery, { category: state.filterCategory });
  const sorted   = sortEntries(filtered, state.sortBy);

  const grid  = document.getElementById('vault-grid');
  const empty = document.getElementById('vault-empty');

  if (grid) renderVaultGrid(grid, sorted, state.vaultLayout === 'list', handlers);

  const isEmpty = sorted.length === 0;
  empty?.classList.toggle('hidden', !isEmpty);
  grid?.classList.toggle('hidden', isEmpty && entries.length > 0);

  // Update subtitle
  const subtitleEl = document.getElementById('vault-view-subtitle');
  if (subtitleEl) subtitleEl.textContent = `${sorted.length} of ${entries.length} password${entries.length !== 1 ? 's' : ''}`;
}

function refreshFavoritesView() {
  const vault    = getVaultData();
  const allEntries = vault?.entries || [];
  const entries  = allEntries.filter(e => !e.deletedAt);
  const favs     = filterFavorites(entries);
  const handlers = getCardHandlers();

  const grid  = document.getElementById('favorites-grid');
  const empty = document.getElementById('favorites-empty');

  if (grid) renderVaultGrid(grid, favs, state.vaultLayout === 'list', handlers);

  empty?.classList.toggle('hidden', favs.length > 0);
}

function refreshTrashView() {
  const vault = getVaultData();
  const entries = vault?.entries || [];
  const deletedEntries = entries.filter(e => !!e.deletedAt);

  const grid  = document.getElementById('trash-grid');
  const empty = document.getElementById('trash-empty');

  if (grid) {
    renderTrashGrid(grid, deletedEntries, {
      onRestore: async (entry) => {
        updateEntry(entry.id, { deletedAt: null });
        await persistVault();
        showToast('Password restored to vault!', 'success');
        refreshAllViews();
      },
      onDeletePerm: async (entry) => {
        const ok = await confirmDialog(
          'Delete Permanently',
          `Permanently delete "${entry.website}"? This cannot be recovered.`,
          'danger'
        );
        if (!ok) return;

        const v = getVaultData();
        v.entries = v.entries.filter(e => e.id !== entry.id);
        setVaultData(v);
        await persistVault();
        showToast('Password permanently deleted.', 'info');
        refreshAllViews();
      }
    });
  }

  const isEmpty = deletedEntries.length === 0;
  empty?.classList.toggle('hidden', !isEmpty);
  grid?.classList.toggle('hidden', isEmpty);

  // Subtitle
  const subtitleEl = document.getElementById('trash-view-subtitle');
  if (subtitleEl) subtitleEl.textContent = `${deletedEntries.length} deleted item${deletedEntries.length !== 1 ? 's' : ''} (kept for 30 days)`;
}

// ── Card event handlers ──────────────────────────

function getCardHandlers() {
  return {
    onCopy: async (field, entry) => {
      const text = field === 'password' ? entry.password : (entry.username || entry.email);
      if (!text) return showToast('Nothing to copy.', 'warning');
      try {
        await copyToClipboard(text, state.clipboardSecs);
        showToast(
          field === 'password' ? `Password copied! Clears in ${state.clipboardSecs}s.` : 'Username copied!',
          'success'
        );
        // Update lastUsed
        updateEntry(entry.id, { lastUsed: new Date().toISOString() });
      } catch {
        showToast('Could not access clipboard. Please copy manually.', 'error');
      }
    },
    onEdit:     (entry) => openEditModal(entry),
    onDelete:   (entry) => deleteEntry(entry),
    onFavorite: (entry) => toggleFavorite(entry),
    onOpen:     (entry) => { if (entry.url) window.open(entry.url, '_blank', 'noopener,noreferrer'); },
  };
}

// ── Auth Events ──────────────────────────────────

function bindAuthEvents() {
  // ── Setup form
  const setupForm = document.getElementById('setup-form');
  if (setupForm) {
    document.getElementById('setup-password')?.addEventListener('input', (e) => {
      updateStrengthMeter('setup-strength-fill', 'setup-strength-label', e.target.value);
    });

    setupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw  = document.getElementById('setup-password').value;
      const cfm = document.getElementById('setup-confirm').value;
      const hint= document.getElementById('setup-hint').value;
      const errEl = document.getElementById('setup-error');

      const { valid, errors } = validateSetupForm(pw, cfm);
      if (!valid) {
        errEl.textContent = errors[0];
        errEl.classList.remove('hidden');
        return;
      }

      errEl.classList.add('hidden');
      setLoading('setup-submit', true, 'Creating…');

      try {
        await setupVault(pw, hint);
        showToast('Vault created successfully!', 'success');
        showApp(true);
      } catch (err) {
        errEl.textContent = 'Failed to create vault: ' + err.message;
        errEl.classList.remove('hidden');
      } finally {
        setLoading('setup-submit', false, 'Create Secure Vault');
      }
    });
  }

  // ── Login tabs
  document.getElementById('login-tab-pw')?.addEventListener('click', () => switchLoginMode('pw'));
  document.getElementById('login-tab-pin')?.addEventListener('click', () => switchLoginMode('pin'));
  document.getElementById('login-tab-bio')?.addEventListener('click', () => switchLoginMode('bio'));

  // PIN auto-submit on 4 digits
  document.getElementById('login-pin-input')?.addEventListener('input', (e) => {
    const pin = e.target.value.trim();
    if (pin.length === 4) {
      handlePinLogin(pin);
    }
  });

  // Biometric trigger
  document.getElementById('login-bio-trigger')?.addEventListener('click', () => {
    handleBioLogin();
  });

  // ── Login form
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const isPinMode = !document.getElementById('login-pin-group')?.classList.contains('hidden');

      if (isPinMode) {
        const pin = document.getElementById('login-pin-input')?.value.trim();
        if (!pin || pin.length !== 4) {
          const errEl = document.getElementById('login-error');
          errEl.textContent = 'Please enter a 4-digit PIN.';
          errEl.classList.remove('hidden');
          return;
        }
        await handlePinLogin(pin);
        return;
      }

      const pw    = document.getElementById('login-password').value;
      const errEl = document.getElementById('login-error');

      errEl.classList.add('hidden');
      setLoading('login-submit', true, 'Unlocking…');

      try {
        const result = await unlockVault(pw);
        if (result.success) {
          document.getElementById('login-password').value = '';
          showApp(true);
        } else {
          errEl.textContent = result.error || 'Incorrect master password.';
          errEl.classList.remove('hidden');
          document.getElementById('login-password').select();
        }
      } finally {
        setLoading('login-submit', false, 'Unlock Vault');
      }
    });
  }

  // ── Reset vault link
  document.getElementById('btn-reset-vault')?.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Reset Vault',
      'This will permanently delete all your passwords. This action cannot be undone.',
      'danger'
    );
    if (ok) {
      await resetVault();
      showToast('Vault has been reset.', 'info');
      showSetupScreen();
    }
  });

  // ── Toggle password visibility (shared handler)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-password');
    if (!btn) return;
    const targetId = btn.dataset.target;
    const input    = document.getElementById(targetId);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.classList.toggle('revealed', show);

    // Swap eye icons
    const eyeNormal = btn.querySelector('.icon-eye');
    let eyeOff = btn.querySelector('.icon-eye-off');

    if (!eyeOff) {
      eyeOff = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      eyeOff.setAttribute('viewBox', '0 0 24 24');
      eyeOff.setAttribute('fill', 'none');
      eyeOff.setAttribute('stroke', 'currentColor');
      eyeOff.setAttribute('stroke-width', '2');
      eyeOff.setAttribute('class', 'icon-eye-off');
      eyeOff.innerHTML = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';
      btn.appendChild(eyeOff);
    }

    if (eyeNormal) eyeNormal.style.display = show ? 'none' : '';
    eyeOff.style.display = show ? '' : 'none';
  });
}

async function handlePinLogin(pin) {
  const errEl = document.getElementById('login-error');
  errEl?.classList.add('hidden');
  setLoading('login-submit', true, 'Unlocking…');

  try {
    const res = await unlockVaultWithPin(pin);
    if (res.success) {
      showToast('Unlocked with Quick PIN!', 'success');
      showApp(true);
    } else {
      errEl.textContent = res.error || 'Incorrect 4-digit PIN.';
      errEl.classList.remove('hidden');
      document.getElementById('login-pin-input').value = '';
    }
  } catch (err) {
    errEl.textContent = err.message || 'Unlock failed.';
    errEl.classList.remove('hidden');
  } finally {
    setLoading('login-submit', false, 'Unlock Vault');
  }
}

async function handleBioLogin() {
  const errEl = document.getElementById('login-error');
  errEl?.classList.add('hidden');

  try {
    const res = await unlockVaultWithBiometric();
    if (res.success) {
      showToast('Unlocked with Biometrics!', 'success');
      showApp(true);
    } else {
      errEl.textContent = res.error || 'Biometric authentication failed.';
      errEl.classList.remove('hidden');
    }
  } catch (err) {
    errEl.textContent = err.message || 'Biometric authentication failed.';
    errEl.classList.remove('hidden');
  }
}

function bindPinAndBioEvents() {
  const updateStatus = async () => {
    const meta = await loadMeta();
    const pinBtnText = document.getElementById('settings-pin-btn-text');
    const pinDesc = document.getElementById('settings-pin-desc');
    if (meta?.pinMeta?.enabled) {
      if (pinBtnText) pinBtnText.textContent = 'Disable PIN';
      if (pinDesc) pinDesc.textContent = 'Quick PIN is active. Click to disable.';
    } else {
      if (pinBtnText) pinBtnText.textContent = 'Set Up PIN';
      if (pinDesc) pinDesc.textContent = 'Unlock vault using a 4-digit PIN';
    }

    const bioBtnText = document.getElementById('settings-bio-btn-text');
    const bioDesc = document.getElementById('settings-bio-desc');
    if (meta?.bioMeta?.enabled) {
      if (bioBtnText) bioBtnText.textContent = 'Disable Biometrics';
      if (bioDesc) bioDesc.textContent = 'Biometric unlock is active. Click to disable.';
    } else {
      if (bioBtnText) bioBtnText.textContent = 'Enable Biometrics';
      if (bioDesc) bioDesc.textContent = 'Touch ID, Face ID, or Windows Hello';
    }
  };

  document.getElementById('btn-settings-open')?.addEventListener('click', updateStatus);

  document.getElementById('settings-btn-pin')?.addEventListener('click', async () => {
    const meta = await loadMeta();
    if (meta?.pinMeta?.enabled) {
      const ok = await confirmDialog('Disable Quick PIN', 'Are you sure you want to disable 4-digit PIN unlock?', 'warning');
      if (ok) {
        await disablePin();
        showToast('Quick PIN disabled.', 'info');
        updateStatus();
      }
    } else {
      hide('modal-settings');
      document.getElementById('setup-pin-form')?.reset();
      hide('setup-pin-error');
      show('modal-setup-pin');
      setTimeout(() => document.getElementById('setup-pin-master-pw')?.focus(), 100);
    }
  });

  document.getElementById('modal-setup-pin-close')?.addEventListener('click', () => {
    hide('modal-setup-pin');
    show('modal-settings');
  });

  document.getElementById('setup-pin-cancel')?.addEventListener('click', () => {
    hide('modal-setup-pin');
    show('modal-settings');
  });

  document.getElementById('setup-pin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const masterPw = document.getElementById('setup-pin-master-pw').value;
    const pin = document.getElementById('setup-pin-code').value;
    const confirm = document.getElementById('setup-pin-confirm').value;
    const errEl = document.getElementById('setup-pin-error');

    if (!masterPw) {
      errEl.textContent = 'Please enter your master password.';
      errEl.classList.remove('hidden');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      errEl.textContent = 'PIN must be exactly 4 digits.';
      errEl.classList.remove('hidden');
      return;
    }
    if (pin !== confirm) {
      errEl.textContent = 'PINs do not match.';
      errEl.classList.remove('hidden');
      return;
    }

    errEl.classList.add('hidden');
    setLoading('setup-pin-submit', true, 'Saving…');

    try {
      const res = await setupPin(masterPw, pin);
      if (res.success) {
        showToast('4-Digit Quick PIN enabled!', 'success');
        hide('modal-setup-pin');
        show('modal-settings');
        updateStatus();
      } else {
        errEl.textContent = res.error || 'Failed to setup PIN.';
        errEl.classList.remove('hidden');
      }
    } catch (err) {
      errEl.textContent = err.message || 'Error occurred.';
      errEl.classList.remove('hidden');
    } finally {
      setLoading('setup-pin-submit', false, 'Save PIN');
    }
  });

  document.getElementById('settings-btn-bio')?.addEventListener('click', async () => {
    const meta = await loadMeta();
    if (meta?.bioMeta?.enabled) {
      const ok = await confirmDialog('Disable Biometrics', 'Disable Touch ID / Windows Hello unlock?', 'warning');
      if (ok) {
        await disableBiometric();
        showToast('Biometric unlock disabled.', 'info');
        updateStatus();
      }
    } else {
      const pw = window.prompt('Enter your master password to authorize Biometric setup:');
      if (!pw) return;
      const res = await setupBiometric(pw);
      if (res.success) {
        showToast('Biometric unlock enabled!', 'success');
        updateStatus();
      } else {
        showToast(`Biometric setup failed: ${res.error}`, 'error');
      }
    }
  });
}

// ── Nav Events ───────────────────────────────────

function bindNavEvents() {
  // Sidebar nav items
  document.querySelectorAll('.sidebar-item[data-view]').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.dataset.view;
      state.currentView = view;
      switchView(view);

      if (view === 'health') renderHealthView(getVaultData()?.entries || [], openEditModal);
      if (view === 'vault')  refreshVaultView();
      if (view === 'favorites') refreshFavoritesView();

      // Close sidebar on mobile
      if (window.innerWidth <= 768) closeMobileSidebar();
    });
  });

  // Data-navigate buttons (stat cards, "View All" links)
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-navigate]');
    if (!el || !isUnlocked()) return;
    const view = el.dataset.navigate;
    state.currentView = view;
    switchView(view);
    if (view === 'vault')  refreshVaultView();
    if (view === 'health') renderHealthView(getVaultData()?.entries || [], openEditModal);
    if (view === 'favorites') refreshFavoritesView();
  });

  // Lock vault
  document.getElementById('btn-lock-vault')?.addEventListener('click', () => {
    lockVault();
    showApp(false);
    showLoginScreen();
  });

  // Theme toggle (navbar)
  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    state.settings.theme = next;
    savePrefs(state.settings);
    persistSettingsToVault();
  });

  // Theme buttons (settings modal)
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      applyTheme(btn.dataset.theme);
    });
  });

  // Accent color buttons (settings modal)
  document.querySelectorAll('.accent-color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.accent-color-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      applyAccent(btn.dataset.color);
    });
  });

  // Mobile hamburger
  document.getElementById('btn-menu-toggle')?.addEventListener('click', toggleMobileSidebar);

  // Sidebar overlay click
  document.getElementById('sidebar-overlay')?.addEventListener('click', closeMobileSidebar);

  // Global search
  const searchInput = document.getElementById('global-search');
  if (searchInput) {
    const doSearch = debounce((q) => {
      state.searchQuery = q;
      if (state.currentView !== 'vault') {
        state.currentView = 'vault';
        switchView('vault');
      }
      refreshVaultView();
    }, 250);

    searchInput.addEventListener('input', (e) => doSearch(e.target.value.trim()));
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.target.value = ''; doSearch(''); } });
  }

  // Sort + category filter
  document.getElementById('vault-sort')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    refreshVaultView();
  });

  document.getElementById('vault-filter-category')?.addEventListener('change', (e) => {
    state.filterCategory = e.target.value;
    refreshVaultView();
  });

  // View toggle (grid / list)
  document.getElementById('btn-view-grid')?.addEventListener('click', () => {
    state.vaultLayout = 'grid';
    document.getElementById('btn-view-grid').classList.add('active');
    document.getElementById('btn-view-list').classList.remove('active');
    document.getElementById('btn-view-grid').setAttribute('aria-pressed', 'true');
    document.getElementById('btn-view-list').setAttribute('aria-pressed', 'false');
    refreshVaultView();
  });

  document.getElementById('btn-view-list')?.addEventListener('click', () => {
    state.vaultLayout = 'list';
    document.getElementById('btn-view-list').classList.add('active');
    document.getElementById('btn-view-grid').classList.remove('active');
    document.getElementById('btn-view-list').setAttribute('aria-pressed', 'true');
    document.getElementById('btn-view-grid').setAttribute('aria-pressed', 'false');
    refreshVaultView();
  });

  // Export (dashboard)
  document.getElementById('btn-export')?.addEventListener('click', handleExport);

  // Import (dashboard)
  document.getElementById('btn-import')?.addEventListener('click', () => {
    document.getElementById('import-file-input')?.click();
  });

  document.getElementById('import-file-input')?.addEventListener('change', handleImport);

  // Empty Trash
  document.getElementById('btn-empty-trash')?.addEventListener('click', async () => {
    const vault = getVaultData();
    const trashCount = (vault?.entries || []).filter(e => e.deletedAt).length;
    if (trashCount === 0) return showToast('Trash is already empty.', 'info');

    const ok = await confirmDialog(
      'Empty Trash',
      `Permanently delete all ${trashCount} item(s) in Trash? This cannot be undone.`,
      'danger'
    );
    if (!ok) return;

    vault.entries = vault.entries.filter(e => !e.deletedAt);
    setVaultData(vault);
    await persistVault();
    showToast('Trash Bin emptied.', 'info');
    refreshAllViews();
  });

  // Expiry preset dropdown change
  document.getElementById('entry-expiry-preset')?.addEventListener('change', (e) => {
    const isCustom = e.target.value === 'custom';
    document.getElementById('entry-custom-expiry-group')?.classList.toggle('hidden', !isCustom);
  });

  // Review expired passwords button (dashboard banner)
  document.getElementById('btn-review-expired')?.addEventListener('click', () => {
    state.currentView = 'health';
    switchView('health');
    renderHealthView(getVaultData()?.entries || [], openEditModal);
  });
}

// ── Mobile Sidebar ───────────────────────────────

function ensureSidebarOverlay() {
  if (!document.getElementById('sidebar-overlay')) {
    const overlay = document.createElement('div');
    overlay.id = 'sidebar-overlay';
    overlay.className = 'sidebar-overlay';
    overlay.addEventListener('click', closeMobileSidebar);
    document.body.appendChild(overlay);
  }
}

function toggleMobileSidebar() {
  ensureSidebarOverlay();
  const sidebar  = document.getElementById('sidebar');
  const overlay  = document.getElementById('sidebar-overlay');
  const btn      = document.getElementById('btn-menu-toggle');
  const isOpen   = sidebar?.classList.toggle('open');
  overlay?.classList.toggle('visible', isOpen);
  btn?.setAttribute('aria-expanded', String(isOpen));
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-overlay')?.classList.remove('visible');
  document.getElementById('btn-menu-toggle')?.setAttribute('aria-expanded', 'false');
}

// ── Vault CRUD Events ────────────────────────────

function bindVaultEvents() {
  // FAB + empty state add button
  document.getElementById('btn-fab-add')?.addEventListener('click', openAddModal);
  document.getElementById('btn-add-empty')?.addEventListener('click', openAddModal);

  // Modal close buttons
  document.getElementById('modal-password-close')?.addEventListener('click', closePasswordModal);
  document.getElementById('modal-password-cancel')?.addEventListener('click', closePasswordModal);

  // Click outside modal to close
  document.getElementById('modal-password')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closePasswordModal();
  });

  // Password strength meter in entry form
  document.getElementById('entry-password')?.addEventListener('input', (e) => {
    updateStrengthMeter('entry-strength-fill', 'entry-strength-label', e.target.value);
    checkDuplicate(e.target.value);
  });

  // Inline generate button in entry form
  document.getElementById('btn-generate-inline')?.addEventListener('click', () => {
    const pw = generatePassword({ ...state.genOptions, ...state.settings });
    const input = document.getElementById('entry-password');
    const cfm   = document.getElementById('entry-confirm-password');
    if (input) input.value = pw;
    if (cfm)   cfm.value   = pw;
    updateStrengthMeter('entry-strength-fill', 'entry-strength-label', pw);
    checkDuplicate(pw);
  });

  // Form submit
  document.getElementById('password-form')?.addEventListener('submit', handleSaveEntry);
}

function checkDuplicate(pw) {
  const vault   = getVaultData();
  const entries = vault?.entries || [];
  const dupeEl  = document.getElementById('password-form-duplicate');
  if (!dupeEl) return;
  const isDupe = isDuplicatePassword(pw, entries, state.editingEntryId);
  dupeEl.classList.toggle('hidden', !isDupe);
}

function openAddModal() {
  if (!isUnlocked()) return;
  state.editingEntryId = null;

  // Reset form
  const form = document.getElementById('password-form');
  if (form) form.reset();

  document.getElementById('modal-password-title').textContent = 'Add Password';
  document.getElementById('modal-password-submit').textContent = 'Save Password';
  document.getElementById('password-form-error').classList.add('hidden');
  document.getElementById('password-form-duplicate').classList.add('hidden');
  document.getElementById('password-history-section')?.classList.add('hidden');

  // Apply generator defaults
  const genDefaults = generatePassword({
    ...state.genOptions,
    length: state.settings.genLength ?? 16,
    symbols: state.settings.genSymbols ?? true,
  });
  // Don't auto-fill, just reset strength meter
  updateStrengthMeter('entry-strength-fill', 'entry-strength-label', '');

  // Reset expiry fields
  setValue('entry-expiry-preset', 'none');
  document.getElementById('entry-custom-expiry-group')?.classList.add('hidden');
  setValue('entry-custom-expiry-date', '');

  show('modal-password');
  setTimeout(() => document.getElementById('entry-website')?.focus(), 100);
}

function openEditModal(entry) {
  if (!isUnlocked()) return;
  state.editingEntryId = entry.id;

  document.getElementById('modal-password-title').textContent = 'Edit Password';
  document.getElementById('modal-password-submit').textContent = 'Update Password';
  document.getElementById('password-form-error').classList.add('hidden');
  document.getElementById('password-form-duplicate').classList.add('hidden');

  // Populate form
  setValue('entry-website',  entry.website || '');
  setValue('entry-url',      entry.url     || '');
  setValue('entry-username', entry.username|| '');
  setValue('entry-email',    entry.email   || '');
  setValue('entry-password', entry.password|| '');
  setValue('entry-confirm-password', entry.password|| '');
  setValue('entry-tags',     (entry.tags   || []).join(', '));
  setValue('entry-notes',    entry.notes   || '');

  const catSelect = document.getElementById('entry-category');
  if (catSelect) catSelect.value = entry.category || 'Personal';

  // Populate expiry fields
  if (entry.expiresAt) {
    setValue('entry-expiry-preset', 'custom');
    document.getElementById('entry-custom-expiry-group')?.classList.remove('hidden');
    try {
      const dateStr = new Date(entry.expiresAt).toISOString().split('T')[0];
      setValue('entry-custom-expiry-date', dateStr);
    } catch {
      setValue('entry-custom-expiry-date', '');
    }
  } else {
    setValue('entry-expiry-preset', 'none');
    document.getElementById('entry-custom-expiry-group')?.classList.add('hidden');
    setValue('entry-custom-expiry-date', '');
  }

  updateStrengthMeter('entry-strength-fill', 'entry-strength-label', entry.password || '');

  // Render password history if available
  const historySec = document.getElementById('password-history-section');
  const historyList = document.getElementById('password-history-list');
  if (historySec && historyList) {
    if (entry.history && entry.history.length > 0) {
      historySec.classList.remove('hidden');
      renderPasswordHistory(historyList, entry.history, (action, pw) => {
        if (action === 'copy') {
          copyToClipboard(pw, state.clipboardSecs);
          showToast(`Old password copied! Clears in ${state.clipboardSecs}s.`, 'success');
        } else if (action === 'restore') {
          setValue('entry-password', pw);
          setValue('entry-confirm-password', pw);
          updateStrengthMeter('entry-strength-fill', 'entry-strength-label', pw);
          showToast('Restored previous password into form.', 'info');
        }
      });
    } else {
      historySec.classList.add('hidden');
    }
  }

  show('modal-password');
  setTimeout(() => document.getElementById('entry-website')?.focus(), 100);
}

function closePasswordModal() {
  hide('modal-password');
  state.editingEntryId = null;
}

async function handleSaveEntry(e) {
  e.preventDefault();

  const data = {
    website:         getValue('entry-website'),
    url:             getValue('entry-url'),
    username:        getValue('entry-username'),
    email:           getValue('entry-email'),
    password:        getValue('entry-password'),
    confirmPassword: getValue('entry-confirm-password'),
    category:        document.getElementById('entry-category')?.value || 'Personal',
    tags:            getValue('entry-tags').split(',').map(t => t.trim()).filter(Boolean),
    notes:           getValue('entry-notes'),
  };

  const errEl = document.getElementById('password-form-error');
  const { valid, errors } = validateEntryForm(data);
  if (!valid) {
    errEl.textContent = errors[0];
    errEl.classList.remove('hidden');
    return;
  }
  errEl.classList.add('hidden');

  const vault   = getVaultData();
  const entries = vault.entries;
  const now     = new Date().toISOString();
  const { score } = measureStrength(data.password);

  // Calculate expiresAt
  const expiryPreset = document.getElementById('entry-expiry-preset')?.value || 'none';
  let expiresAt = null;
  if (expiryPreset === 'custom') {
    const customDate = document.getElementById('entry-custom-expiry-date')?.value;
    if (customDate) expiresAt = new Date(customDate).toISOString();
  } else if (expiryPreset !== 'none') {
    const days = parseInt(expiryPreset, 10);
    if (!isNaN(days)) {
      expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    }
  }

  if (state.editingEntryId) {
    // Update existing entry
    const idx = entries.findIndex(e => e.id === state.editingEntryId);
    if (idx !== -1) {
      const existing = entries[idx];
      let history = existing.history || [];
      if (existing.password && existing.password !== data.password) {
        history = [
          { password: existing.password, changedAt: existing.updatedAt || existing.createdAt || now },
          ...history
        ].slice(0, 5);
      }

      entries[idx] = {
        ...entries[idx],
        website:   data.website,
        url:       data.url,
        username:  data.username,
        email:     data.email,
        password:  data.password,
        category:  data.category,
        tags:      data.tags,
        notes:     data.notes,
        updatedAt: now,
        expiresAt,
        history,
        strength:  { score },
      };
    }
    showToast('Password updated!', 'success');
  } else {
    // Add new entry
    entries.push({
      id:        uuid(),
      website:   data.website,
      url:       data.url,
      username:  data.username,
      email:     data.email,
      password:  data.password,
      category:  data.category,
      tags:      data.tags,
      notes:     data.notes,
      favorite:  false,
      createdAt: now,
      updatedAt: now,
      expiresAt: expiresAt,
      lastUsed:  null,
      history:   [],
      deletedAt: null,
      strength:  { score },
    });
    showToast('Password saved!', 'success');
  }

  setVaultData(vault);
  await persistVault();
  closePasswordModal();
  refreshAllViews();
}

function updateEntry(id, patch) {
  const vault = getVaultData();
  if (!vault) return;
  const idx = vault.entries.findIndex(e => e.id === id);
  if (idx !== -1) {
    vault.entries[idx] = { ...vault.entries[idx], ...patch };
    setVaultData(vault);
    persistVault().catch(() => {});
  }
}

async function deleteEntry(entry) {
  updateEntry(entry.id, { deletedAt: new Date().toISOString() });
  await persistVault();
  showToast('Moved to Trash Bin (stored for 30 days).', 'info');
  refreshAllViews();
}

async function toggleFavorite(entry) {
  updateEntry(entry.id, { favorite: !entry.favorite });
  await persistVault();
  showToast(entry.favorite ? 'Removed from favorites.' : 'Added to favorites!', 'success');
  refreshAllViews();
}

// ── Generator Events ──────────────────────────────

function bindGeneratorEvents() {
  const lengthSlider = document.getElementById('gen-length');
  const lengthVal    = document.getElementById('gen-length-value');

  if (lengthSlider) {
    lengthSlider.addEventListener('input', () => {
      state.genOptions.length = parseInt(lengthSlider.value, 10);
      if (lengthVal) lengthVal.textContent = lengthSlider.value;
      autoGenerate();
    });
  }

  const checkboxMap = {
    'gen-uppercase':        'uppercase',
    'gen-lowercase':        'lowercase',
    'gen-numbers':          'numbers',
    'gen-symbols':          'symbols',
    'gen-exclude-similar':  'excludeSimilar',
    'gen-exclude-ambiguous':'excludeAmbiguous',
    'gen-pronounceable':    'pronounceable',
  };

  Object.entries(checkboxMap).forEach(([id, key]) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      state.genOptions[key] = e.target.checked;
      autoGenerate();
    });
  });

  document.getElementById('btn-generate')?.addEventListener('click', autoGenerate);

  document.getElementById('btn-gen-copy')?.addEventListener('click', async () => {
    const pw = document.getElementById('gen-password-output')?.textContent;
    if (!pw || pw === 'Click Generate') return showToast('Generate a password first.', 'warning');
    try {
      await copyToClipboard(pw, state.clipboardSecs);
      showToast(`Copied! Clears in ${state.clipboardSecs}s.`, 'success');
    } catch {
      showToast('Copy failed.', 'error');
    }
  });

  // Generate on page load
  autoGenerate();
}

function autoGenerate() {
  const pw = generatePassword(state.genOptions);
  updateGeneratorOutput(pw, state.genOptions);
}

// ── Settings Events ───────────────────────────────

function bindSettingsEvents() {
  document.getElementById('btn-settings-open')?.addEventListener('click', () => {
    populateSettingsUI(state.settings);
    show('modal-settings');
  });

  document.getElementById('modal-settings-close')?.addEventListener('click', () => {
    saveCurrentSettings();
    hide('modal-settings');
  });

  document.getElementById('modal-settings')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) { saveCurrentSettings(); hide('modal-settings'); }
  });

  document.getElementById('settings-btn-export')?.addEventListener('click', () => {
    hide('modal-settings');
    handleExport();
  });

  document.getElementById('settings-btn-import')?.addEventListener('click', () => {
    hide('modal-settings');
    document.getElementById('import-file-input')?.click();
  });

  document.getElementById('settings-btn-reset')?.addEventListener('click', async () => {
    hide('modal-settings');
    const ok = await confirmDialog(
      'Reset Vault',
      'This will permanently delete ALL passwords and your master password. This cannot be undone.',
      'danger'
    );
    if (ok) {
      await resetVault();
      showToast('Vault has been reset.', 'warning');
      showSetupScreen();
    }
  });
}

function bindChangePasswordEvents() {
  // Open modal button (on Settings screen)
  document.getElementById('settings-btn-change-password')?.addEventListener('click', () => {
    // Hide settings modal, show change password modal
    hide('modal-settings');
    // Reset form fields
    const form = document.getElementById('change-password-form');
    if (form) form.reset();
    hide('change-pw-error');
    updateStrengthMeter('change-pw-strength-fill', 'change-pw-strength-label', '');
    show('modal-change-password');
    setTimeout(() => document.getElementById('change-pw-current')?.focus(), 100);
  });

  // Close modal button
  document.getElementById('modal-change-pw-close')?.addEventListener('click', () => {
    hide('modal-change-password');
    show('modal-settings');
  });

  // Cancel button
  document.getElementById('change-pw-cancel')?.addEventListener('click', () => {
    hide('modal-change-password');
    show('modal-settings');
  });

  // Strength meter update on typing new password
  document.getElementById('change-pw-new')?.addEventListener('input', (e) => {
    updateStrengthMeter('change-pw-strength-fill', 'change-pw-strength-label', e.target.value);
  });

  // Form submit
  document.getElementById('change-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPw = document.getElementById('change-pw-current').value;
    const newPw     = document.getElementById('change-pw-new').value;
    const confirmPw = document.getElementById('change-pw-confirm').value;
    const hint      = document.getElementById('change-pw-hint').value;
    const errEl     = document.getElementById('change-pw-error');

    // Validation
    const { valid, errors } = validateSetupForm(newPw, confirmPw);
    if (!valid) {
      errEl.textContent = errors[0];
      errEl.classList.remove('hidden');
      return;
    }

    if (currentPw === newPw) {
      errEl.textContent = 'New password cannot be the same as current password.';
      errEl.classList.remove('hidden');
      return;
    }

    errEl.classList.add('hidden');
    setLoading('change-pw-submit', true, 'Updating…');

    try {
      const result = await changeMasterPassword(currentPw, newPw, hint);

      if (result.success) {
        showToast('Master password changed successfully!', 'success');
        hide('modal-change-password');
        show('modal-settings');
      } else {
        errEl.textContent = result.error || 'Failed to change master password.';
        errEl.classList.remove('hidden');
      }
    } catch (err) {
      errEl.textContent = err.message || 'An error occurred.';
      errEl.classList.remove('hidden');
    } finally {
      setLoading('change-pw-submit', false, 'Update Password');
    }
  });
}

function saveCurrentSettings() {
  const ui = readSettingsUI();
  state.settings = { ...state.settings, ...ui };
  state.clipboardSecs = ui.clipboardSecs;
  savePrefs(state.settings);
  applyTheme(ui.theme);
  applyAccent(ui.accent);

  // Update auto-lock
  startAutoLock(ui.autoLockMins);

  // Persist settings inside vault
  persistSettingsToVault();
}

async function persistSettingsToVault() {
  const vault = getVaultData();
  if (!vault) return;
  vault.settings = { ...state.settings };
  setVaultData(vault);
  try { await persistVault(); } catch { /* non-critical */ }
}

// ── Export ────────────────────────────────────────

async function handleExport() {
  if (!isUnlocked()) return showToast('Unlock the vault first.', 'warning');

  try {
    const stored  = await loadVault();
    const meta    = await loadMeta();
    if (!stored || !meta) return showToast('No vault data to export.', 'warning');

    const filename = exportVault(stored, meta);

    // Update last backup timestamp
    const newMeta = { ...meta, lastBackup: new Date().toISOString() };
    await saveMeta(newMeta);
    updateBackupDate(newMeta.lastBackup);

    showToast(`Exported: ${filename}`, 'success', 5000);
  } catch (err) {
    showToast(`Export failed: ${err.message}`, 'error');
  }
}

// ── Import ────────────────────────────────────────

async function handleImport(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = '';

  try {
    const currentVault = getVaultData();
    if (!currentVault) {
      throw new Error('Vault must be unlocked to import passwords.');
    }

    const imported = await parseImportFile(file);

    // Ask for the master password to verify the imported backup
    const pw = promptForImportPassword();
    if (pw === null) return; // user cancelled prompt

    // Derive key from import and attempt decryption
    const salt = b64buf(imported.salt);
    const key  = await deriveKey(pw, salt);

    const { decrypt } = await import('./crypto.js');
    const plain = await decrypt(key, imported.vault.ciphertext, imported.vault.iv);
    const vault = JSON.parse(plain);

    if (!vault.entries || !Array.isArray(vault.entries)) {
      throw new Error('Imported vault has invalid structure.');
    }

    // Confirm merge
    const curEntries = currentVault.entries?.length ?? 0;
    const ok = await confirmDialog(
      'Import Vault',
      `This will merge ${vault.entries.length} passwords from the backup file into your current vault (${curEntries} passwords). Continue?`,
      'warning'
    );
    if (!ok) return;

    let addedCount = 0;
    let updatedCount = 0;
    const currentEntries = currentVault.entries || [];

    for (const importedEntry of vault.entries) {
      // Find matching entry by ID or (website + username/email)
      const existingIndex = currentEntries.findIndex(e => 
        e.id === importedEntry.id || 
        (e.website && importedEntry.website && e.website.toLowerCase() === importedEntry.website.toLowerCase() && 
         (e.username || '').toLowerCase() === (importedEntry.username || '').toLowerCase() &&
         (e.email || '').toLowerCase() === (importedEntry.email || '').toLowerCase())
      );

      if (existingIndex !== -1) {
        // Overwrite/update existing entry fields but keep original id and timestamps if desired, or merge them
        currentEntries[existingIndex] = {
          ...currentEntries[existingIndex],
          ...importedEntry,
          id: currentEntries[existingIndex].id, // retain local id
          updatedAt: new Date().toISOString()
        };
        updatedCount++;
      } else {
        // Add new entry
        currentEntries.push({
          ...importedEntry,
          id: importedEntry.id || uuid(),
          createdAt: importedEntry.createdAt || new Date().toISOString(),
          updatedAt: importedEntry.updatedAt || new Date().toISOString()
        });
        addedCount++;
      }
    }

    currentVault.entries = currentEntries;
    setVaultData(currentVault);
    await persistVault();

    showToast(`Import complete! Added ${addedCount} and updated ${updatedCount} passwords.`, 'success', 5000);
    refreshAllViews();
  } catch (err) {
    showToast(`Import failed: ${err.message}`, 'error', 6000);
  }
}

function promptForImportPassword() {
  // Simple browser prompt for the import password
  return window.prompt('Enter the master password for this backup to verify and import it:');
}

// ── Keyboard Shortcuts ────────────────────────────

function bindKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!isUnlocked()) return;

    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key === 'n') { e.preventDefault(); openAddModal(); }
    if (ctrl && e.key === 'f') { e.preventDefault(); document.getElementById('global-search')?.focus(); }
    if (ctrl && e.key === 'l') { e.preventDefault(); lockVault(); showLoginScreen(); }
    if (e.key === 'Escape') {
      hide('modal-password');
      hide('modal-settings');
    }
  });
}

// ── Activity Tracking (for auto-lock) ───────────

function bindActivityTracking() {
  ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(ev => {
    document.addEventListener(ev, resetActivityTimer, { passive: true });
  });
}

// ── Helpers ───────────────────────────────────────

function show(id) { document.getElementById(id)?.classList.remove('hidden'); }
function hide(id) { document.getElementById(id)?.classList.add('hidden'); }
function getValue(id) { return document.getElementById(id)?.value ?? ''; }
function setValue(id, val) { const el = document.getElementById(id); if (el) el.value = val; }

function setLoading(btnId, loading, text) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.textContent = text;
}

// ── Start ─────────────────────────────────────────

init().catch(err => {
  console.error('[App] Initialization failed:', err);
  document.getElementById('loading-screen').innerHTML =
    `<p style="color:var(--color-danger);text-align:center;padding:2rem">Failed to initialize LockVault.<br><small>${err.message}</small></p>`;
});
