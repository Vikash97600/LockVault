# LockVault — Professional Offline Password Manager

<p align="center">
  <img src="icons/icon.svg" alt="LockVault Logo" width="96" />
</p>

<p align="center">
  <strong>A production-quality, fully offline password manager</strong><br/>
  AES-256-GCM encryption · PBKDF2 key derivation · IndexedDB storage · PWA
</p>

---

## Overview

LockVault is a browser-based password manager that never sends your data anywhere. All passwords are encrypted locally using the browser's **Web Crypto API** before being stored in **IndexedDB**. The master password is never stored — it is used each time to derive the encryption key.

## Features

| Feature | Details |
|---|---|
| 🔐 **Encryption** | AES-256-GCM with PBKDF2 (310,000 iterations, SHA-256) |
| 🗄️ **Storage** | IndexedDB primary + localStorage fallback |
| 📋 **Clipboard** | Auto-clears after configurable delay (default 30 s) |
| 🔑 **Generator** | Crypto-secure, length 8–128, pronounceable mode, entropy score |
| 🏥 **Health** | Detects weak, duplicate, and old passwords with a security score |
| 🌗 **Theming** | Dark/light mode + 6 accent colors |
| 📦 **Export** | Encrypted JSON backup (never decrypted on disk) |
| 📥 **Import** | Validate + merge from any LockVault backup (retaining existing local entries) |
| 🔐 **Change Password** | Safely change master password (atomically re-encrypts vault data with new derived key) |
| 📱 **PWA** | Installable, offline-first, service worker cached |
| ⌨️ **Shortcuts** | Ctrl+N (add), Ctrl+F (search), Ctrl+L (lock), Escape |
| ♿ **Accessible** | ARIA labels, keyboard navigation, focus management |

---

## Architecture

```
PasswordManager/
├── index.html              # App shell — all screens inline
├── css/
│   ├── variables.css       # Design tokens (colors, spacing, typography)
│   ├── style.css           # Global styles, layout, buttons, forms
│   ├── components.css      # Feature components (cards, modals, health)
│   └── responsive.css      # Mobile-first breakpoints
├── js/
│   ├── app.js              # Entry point — event orchestration
│   ├── auth.js             # Setup, login, lock, auto-lock timer
│   ├── crypto.js           # Web Crypto API wrapper (PBKDF2, AES-GCM)
│   ├── storage.js          # IndexedDB/localStorage persistence
│   ├── ui.js               # DOM rendering (cards, stats, health, rings)
│   ├── generator.js        # Password generation, entropy, strength
│   ├── search.js           # Filtering and sorting
│   ├── export.js           # Encrypted vault export
│   ├── import.js           # Backup file validation and import
│   ├── settings.js         # Theme, accent, auto-lock, generator defaults
│   ├── validation.js       # Form validation, duplicate detection
│   └── utils.js            # Clipboard, toasts, date formatting, UUID
├── icons/                  # App icons (SVG)
├── manifest.json           # PWA Web App Manifest
├── service-worker.js       # Cache-first offline service worker
└── README.md
```

---

## Installation

LockVault requires **no build step** and **no server**. Just open `index.html` in a modern browser.

### Option A — Open directly
```
File > Open > index.html
```
> ⚠️ Some browsers restrict Web Crypto API on `file://` URLs. Use Option B if you see errors.

### Option B — Local server (recommended)

Using Python:
```bash
python -m http.server 8080
# Open http://localhost:8080
```

Using Node.js:
```bash
npx serve .
# Open the printed URL
```

Using VS Code: Install the **Live Server** extension and click "Go Live".

---

## How Encryption Works

```
Master Password
      │
      ▼
   PBKDF2 (310,000 iterations, SHA-256, 32-byte random salt)
      │
      ▼
   AES-256-GCM Key  ────────────────────────────────────────────────────────────────────────────────────────┐
      │                                                                                                      │
      ▼                                                                                                      │
   JSON Vault (plaintext in memory only)                                                                     │
      │                                                                                                      │
      ▼                                                                                                      │
   encrypt(key, JSON)  →  { ciphertext (base64), IV (base64) }  ──────── stored in IndexedDB               │
                                                                                                             │
   hashPassword(master, salt)  →  SHA-256 hash  ─────────────────────────── stored in metadata             │
                                                                                                             │
   On next unlock: derive key again → compare hash → attempt decrypt                                        │
```

### What is stored?

| Data | Stored? | Where |
|---|---|---|
| Encrypted vault (ciphertext) | ✅ | IndexedDB |
| Random IV | ✅ | IndexedDB |
| Random salt | ✅ | IndexedDB metadata |
| SHA-256 hash (for fast-fail) | ✅ | IndexedDB metadata |
| Password hint (optional) | ✅ | IndexedDB metadata |
| Master password | ❌ | Never |
| Session key (CryptoKey) | ❌ | In-memory only |
| Plaintext passwords | ❌ | Never |

---

## Security Notes

- **PBKDF2 iterations**: 310,000 (OWASP 2023 minimum for SHA-256)
- **AES-GCM**: 256-bit key, 96-bit random IV per save — provides both encryption and authentication (tamper detection)
- **Salt**: 32 bytes (256-bit) — random per vault — makes rainbow tables useless
- **Session key**: Held as a non-extractable `CryptoKey` object; wiped from memory on lock
- **Clipboard**: Auto-cleared after a configurable period (default 30 s)
- **No telemetry**: Zero network requests (except Google Favicon API for site logos, which is optional)
- **No dependencies**: Zero third-party libraries — no supply-chain risk

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + N` | Add new password |
| `Ctrl + F` | Focus search bar |
| `Ctrl + L` | Lock vault |
| `Escape` | Close modal |

---

## Future Roadmap

The codebase is structured to support these additions without major refactoring:

- [ ] Cloud sync (service worker background sync stub already in place)
- [ ] Biometric authentication (WebAuthn/Passkey)
- [ ] Browser extension (content script autofill)
- [ ] 2FA TOTP generation
- [ ] Secure notes (encrypted text files)
- [ ] File encryption
- [ ] Multiple vaults
- [ ] QR code login
- [ ] Password sharing (encrypted, time-limited)
- [ ] Passkey support (WebAuthn)

---

## Browser Support

| Browser | Supported |
|---|---|
| Chrome / Edge 90+ | ✅ |
| Firefox 90+ | ✅ |
| Safari 15.4+ | ✅ |
| Mobile Chrome | ✅ |
| Mobile Safari | ✅ |

Requires: Web Crypto API, IndexedDB, ES6 Modules, CSS Custom Properties.

---

## License

MIT License — free to use, modify, and distribute.

---

<p align="center">Built with ❤️ — Your passwords never leave your device 🔒</p>
