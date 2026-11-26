// Folder membership rules (no DOM, no STATE). An entry belongs to at most one folder;
// tags are for multi-grouping. Every path that changes membership (batch move, folder save,
// import, load) goes through these helpers so the rule can't be bypassed.

// Move `ids` into folder `targetId`, removing them from every other folder.
// Returns a new folders array; the input is not mutated.
export function moveEntriesToFolder(folders, targetId, ids) {
  const moving = new Set(ids);
  return folders.map(f => {
    const kept = (f.entryIds || []).filter(id => !moving.has(id));
    if (f.id !== targetId) return { ...f, entryIds: kept };
    return { ...f, entryIds: [...kept, ...ids.filter((id, i) => ids.indexOf(id) === i)] };
  });
}

// Fix data that breaks the rule (old vaults, merged imports): if an entry is in several
// folders, the first one in list order keeps it. Also drops duplicate ids in one folder.
// Returns a new folders array.
export function enforceSingleFolder(folders) {
  const seen = new Set();
  return folders.map(f => ({
    ...f,
    entryIds: (f.entryIds || []).filter(id => (seen.has(id) ? false : (seen.add(id), true))),
  }));
}

export const FOLDER_NAME_MAX = 64;

// Validate a folder name from the folder modal. `selfId` is the folder being renamed
// (excluded from the duplicate check). Returns an error message or ''.
export function folderNameError(name, folders, selfId = null) {
  const n = String(name || '').trim();
  if (!n) return 'Enter a folder name';
  if (n.length > FOLDER_NAME_MAX) return `Folder name: max ${FOLDER_NAME_MAX} characters (now ${n.length})`;
  const key = n.toLowerCase();
  const dup = folders.find(f => f.id !== selfId && String(f.name || '').trim().toLowerCase() === key);
  if (dup) return `A folder named "${dup.name}" already exists`;
  return '';
}

export function folderOf(folders, entryId) {
  const f = folders.find(x => (x.entryIds || []).includes(entryId));
  return f ? f.id : null;
}
