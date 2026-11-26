// Filter + pagination logic shared by the vault and the iOS viewer: no DOM, no STATE import.
// The caller passes `entries` plus the relevant state slices.
// No FEATURE_* gating: a pruned build never populates the matching state slice, so it's a no-op.
import { getSearchableText, PREVIEWABLE_TYPES, normalizeLabel } from '../../vault/core/fields.js';

// Tags are lowercased everywhere, so "Work" and "work" share one chip.
export function getAllTags(entries) {
  const tagSet = new Set();
  entries.forEach(e => {
    (e.tags || []).forEach(t => tagSet.add(String(t).toLowerCase()));
  });
  return Array.from(tagSet).sort();
}

// "Login" and "login" are the same field and merge into one option.
// key = lowercase+trimmed, for comparison; label keeps the first-seen casing, for display.
export function getAllNonEncryptedFieldLabels(entries) {
  const map = new Map();
  entries.forEach(e => {
    (e.fields || []).forEach(f => {
      if (f.encrypted) return;
      const key = normalizeLabel(f.label);
      if (!key || map.has(key)) return;
      map.set(key, { key, label: (f.label || '').trim() });
    });
  });
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
}

// Unique previewable field labels in `entries` (compared lowercase+trimmed), with the number of
// entries carrying each. One count per entry, even if it has several fields with the same label.
export function getPreviewCandidates(entries) {
  const map = new Map();
  for (const e of entries) {
    const seen = new Set();
    for (const f of e.fields || []) {
      if (f.encrypted) continue;
      if (!PREVIEWABLE_TYPES.includes(f.type)) continue;
      const key = normalizeLabel(f.label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const cur = map.get(key);
      if (cur) cur.count += 1;
      else map.set(key, { key, label: (f.label || '').trim(), count: 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
}

// Lists of 10 or fewer show every candidate; larger lists show only labels present in more than 3 entries.
export function visiblePreviewCandidates(candidates, listLength) {
  if (listLength <= 10) return candidates;
  return candidates.filter(c => c.count > 3);
}

export function prunePreviewSelection(candidates, listLength, selection) {
  const valid = new Set(visiblePreviewCandidates(candidates, listLength).map(c => c.key));
  return (selection || []).filter(k => valid.has(k));
}

// Multi-tag chips are OR: an entry matches if it has any selected tag. Case-insensitive, so
// legacy mixed-case tags still match their chip.
export function filterByTags(entries, activeTagFilters) {
  if (!activeTagFilters || !activeTagFilters.length) return entries;
  const active = activeTagFilters.map(t => String(t).toLowerCase());
  return entries.filter(e => {
    const tags = (e.tags || []).map(t => String(t).toLowerCase());
    return active.some(tf => tags.includes(tf));
  });
}

export function filterByFolder(entries, activeFolderFilter, folders) {
  if (!activeFolderFilter) return entries;
  const folder = (folders || []).find(f => f.id === activeFolderFilter);
  if (!folder) return entries;
  return entries.filter(e => folder.entryIds.includes(e.id));
}

export function filterBySearch(entries, query, advancedSearch) {
  if (!query) return entries;
  const q = query.toLowerCase().trim();
  const adv = advancedSearch || {};

  return entries.filter(e => {
    const name = (e.name || '').toLowerCase();
    const searchable = getSearchableText(e).toLowerCase();
    const tags = (e.tags || []).map(t => t.toLowerCase());

    const matchesName = name.includes(q);
    const matchesTags = tags.some(t => t.includes(q));
    const matchesSearchable = searchable.includes(q);

    if (adv.inFields && adv.inFields.length) {
      // inFields stores normalized keys, so compare case-insensitively.
      const fieldValues = (e.fields || [])
        .filter(f => !f.encrypted && adv.inFields.includes(normalizeLabel(f.label)))
        .map(f => `${f.label} ${f.value}`.toLowerCase())
        .join(' ');
      const matchesFields = fieldValues.includes(q);
      return matchesName || matchesTags || matchesFields;
    }

    return matchesName || matchesTags || matchesSearchable;
  });
}

export function filterByDate(entries, advancedSearch) {
  const adv = advancedSearch || {};
  if (!adv.dateFrom && !adv.dateTo) return entries;

  // Both bounds parsed as LOCAL time: new Date('YYYY-MM-DD') is UTC midnight, off by the UTC
  // offset.
  const from = adv.dateFrom ? new Date(adv.dateFrom + 'T00:00:00') : null;
  const to = adv.dateTo ? new Date(adv.dateTo + 'T23:59:59.999') : null;

  const mode = adv.dateMode;

  return entries.filter(e => {
    const dateStr = mode === 'created' ? e.createdAt : e.updatedAt;
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}

// Pipeline order: tag, folder, search, date. `state` holds the filter params (same keys in both
// apps' STATE); `entries` is passed explicitly.
export function applyAllFilters(entries, state, query) {
  let out = [...entries];
  out = filterByTags(out, state.activeTagFilters);
  out = filterByFolder(out, state.activeFolderFilter, state.folders);
  out = filterBySearch(out, query, state.advancedSearch);
  out = filterByDate(out, state.advancedSearch);
  return out;
}

export function getPaginatedEntries(filtered, pagination) {
  const { page, pageSize } = pagination;
  if (pageSize === -1) return filtered;
  const start = (page - 1) * pageSize;
  return filtered.slice(start, start + pageSize);
}

// `totalItems` is the filtered list length. It also accepts the list itself, since older call
// sites passed the array.
export function getTotalPages(totalItems, pagination) {
  const { pageSize } = pagination;
  if (pageSize === -1) return 1;
  const n = Array.isArray(totalItems) ? totalItems.length : totalItems;
  return Math.max(1, Math.ceil(n / pageSize));
}
