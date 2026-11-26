// Sort logic shared by the vault and the iOS viewer: no DOM, no STATE import. The caller passes
// the sort spec / state explicitly, so the two apps can't drift apart.

// Sorts a copy by { field: 'name'|'createdAt'|'updatedAt', dir: 'asc'|'desc' }. ISO date strings
// sort lexicographically. Names compare like a person reads them: accents next to their base
// letter, case-insensitive, digit runs as numbers.
const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function sortEntries(entries, sort) {
  const { field, dir } = sort;
  const mult = dir === 'asc' ? 1 : -1;
  const arr = [...entries];
  arr.sort((a, b) => {
    if (field === 'name') return nameCollator.compare(a.name || '', b.name || '') * mult;
    const va = a[field] || '';
    const vb = b[field] || '';
    if (va < vb) return -1 * mult;
    if (va > vb) return 1 * mult;
    return 0;
  });
  return arr;
}

// Applies a "<field>:<dir>" select value (e.g. "name:asc") to a STATE-like object: mutates
// state.sort and resets the page to 1.
export function applySortSpec(state, value) {
  const [field, dir] = String(value).split(':');
  if (field) state.sort.field = field;
  if (dir) state.sort.dir = dir;
  state.pagination.page = 1;
}
