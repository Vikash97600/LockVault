/**
 * js/search.js — Real-time search and sorting
 */

// ── Text normalisation ───────────────────────────

const normalise = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ── Filter ───────────────────────────────────────

/**
 * Filter vault entries by a search query.
 * Searches: website, url, username, email, tags, category, notes.
 * @param {object[]} entries
 * @param {string}   query
 * @param {object}   filters — { category: string }
 * @returns {object[]}
 */
export function filterEntries(entries, query = '', filters = {}) {
  let result = [...entries];

  // Category filter
  if (filters.category && filters.category !== 'all') {
    result = result.filter(e => e.category === filters.category);
  }

  // Text search
  const q = normalise(query.trim());
  if (q) {
    result = result.filter(e => {
      const fields = [
        e.website,
        e.url,
        e.username,
        e.email,
        e.notes,
        e.category,
        ...(e.tags || []),
      ];
      return fields.some(f => normalise(f).includes(q));
    });
  }

  return result;
}

// ── Sort ─────────────────────────────────────────

/**
 * Sort vault entries.
 * @param {object[]} entries
 * @param {'newest'|'oldest'|'alpha'|'recently-used'|'strength-asc'|'strength-desc'} sortBy
 * @returns {object[]}
 */
export function sortEntries(entries, sortBy = 'newest') {
  const sorted = [...entries];

  switch (sortBy) {
    case 'newest':
      return sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    case 'oldest':
      return sorted.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    case 'alpha':
      return sorted.sort((a, b) => normalise(a.website).localeCompare(normalise(b.website)));
    case 'recently-used':
      return sorted.sort((a, b) => {
        const la = a.lastUsed ? new Date(a.lastUsed) : new Date(0);
        const lb = b.lastUsed ? new Date(b.lastUsed) : new Date(0);
        return lb - la;
      });
    case 'strength-asc':
      return sorted.sort((a, b) => (a.strength?.score ?? 0) - (b.strength?.score ?? 0));
    case 'strength-desc':
      return sorted.sort((a, b) => (b.strength?.score ?? 0) - (a.strength?.score ?? 0));
    default:
      return sorted;
  }
}

// ── Favorites filter ─────────────────────────────

export function filterFavorites(entries) {
  return entries.filter(e => e.favorite);
}

// ── Expiry filter & status ────────────────────────

export function getExpiryStatus(entry) {
  if (!entry.expiresAt) return { isExpired: false, isExpiringSoon: false, daysRemaining: null };
  const now = Date.now();
  const expiry = new Date(entry.expiresAt).getTime();
  const diffMs = expiry - now;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs <= 0) {
    return { isExpired: true, isExpiringSoon: false, daysRemaining: 0 };
  } else if (daysRemaining <= 7) {
    return { isExpired: false, isExpiringSoon: true, daysRemaining };
  } else {
    return { isExpired: false, isExpiringSoon: false, daysRemaining };
  }
}

export function filterExpired(entries) {
  return entries.filter(e => {
    const status = getExpiryStatus(e);
    return status.isExpired || status.isExpiringSoon;
  });
}
