// "Add everything as new" import (no DOM, no STATE): every imported entry and folder becomes
// a new item, so nothing is overwritten and nothing is skipped (importing twice gives two copies).
// Fresh ids, " (n)" name suffixes on collisions, and folders re-pointed to the new entry ids.
import { FOLDER_NAME_MAX } from './folder-membership.js';

const ENTRY_NAME_MAX = 255;

function newId(prefix = '') {
  return prefix + crypto.randomUUID().replace(/-/g, '');
}

// "Gmail" stays "Gmail" if free, else "Gmail (1)", "Gmail (2)"…; kept within `max` chars.
export function uniqueName(name, taken, max) {
  const base = String(name || '').trim() || 'Untitled';
  const key = s => s.trim().toLowerCase();
  if (!taken.has(key(base))) { taken.add(key(base)); return base; }
  for (let i = 1; ; i++) {
    const suffix = ` (${i})`;
    const candidate = base.slice(0, Math.max(1, max - suffix.length)) + suffix;
    if (!taken.has(key(candidate))) { taken.add(key(candidate)); return candidate; }
  }
}

export function addImportAsNew(existingEntries, existingFolders, importedEntries, importedFolders = []) {
  const takenEntryNames = new Set(existingEntries.map(e => String(e.name || '').trim().toLowerCase()));
  const idMap = new Map();
  const added = importedEntries.map(src => {
    const id = newId();
    if (src.id != null) idMap.set(src.id, id);
    return { ...structuredClone(src), id, name: uniqueName(src.name, takenEntryNames, ENTRY_NAME_MAX) };
  });

  const takenFolderNames = new Set(existingFolders.map(f => String(f.name || '').trim().toLowerCase()));
  const seenMembers = new Set();
  const newFolders = (importedFolders || []).map(f => ({
    id: newId('folder_').slice(0, 23),
    name: uniqueName(f.name, takenFolderNames, FOLDER_NAME_MAX),
    // Re-point to the new ids; drop ids not in the file and keep one folder per entry.
    entryIds: (f.entryIds || [])
      .map(oldId => idMap.get(oldId))
      .filter(id => id && !seenMembers.has(id) && seenMembers.add(id)),
  }));

  return {
    entries: [...existingEntries, ...added],
    folders: [...existingFolders, ...newFolders],
    addedEntries: added.length,
    addedFolders: newFolders.length,
  };
}

// A vault backup (Export JSON) is an encrypted blob: { v, salt, iv, iterations, data }.
export function looksLikeVaultBackup(obj) {
  return !!obj && typeof obj === 'object' && typeof obj.salt === 'string'
    && typeof obj.iv === 'string' && typeof obj.data === 'string';
}
