import { formatDateFieldValue } from '../../shared/utils.js';

const FIELD_TYPES = {
  text: { label: 'Text', icon: 'Aa', sensitive: false },
  multiline: { label: 'Multi-line text', icon: '📝', sensitive: false },
  password: { label: 'Password', icon: '🔒', sensitive: true },
  numeric: { label: 'Number', icon: '#', sensitive: false },
  date: { label: 'Date', icon: '📅', sensitive: false },
  url: { label: 'URL', icon: '🔗', sensitive: false },
  email: { label: 'Email', icon: '✉', sensitive: false },
  table: { label: 'Table', icon: '🔢', sensitive: false },
  bip39: { label: 'BIP-39 phrase', icon: '🔑', sensitive: true },
};

const FIELD_TYPE_KEYS = Object.keys(FIELD_TYPES);

// Single-line, non-sensitive types that can be shown as row preview columns.
const PREVIEWABLE_TYPES = ['text', 'numeric', 'url', 'email', 'date'];

function normalizeLabel(label) {
  return (label || '').trim().toLowerCase();
}

function createField(type, label = '', value = '') {
  const ft = FIELD_TYPES[type];
  const field = {
    id: crypto.randomUUID().replace(/-/g, ''),
    type,
    label: label || ft.label,
    value,
    encrypted: ft.sensitive,
    withTime: (type === 'date') ? false : undefined,
  };
  if (type === 'table') {
    field.columns = ['Column 1', 'Column 2'];
    field.rows = [['', '']];
  }
  if (type === 'bip39') {
    field.wordCount = 12;
  }
  return field;
}

function getSearchableText(entry) {
  if (!entry.fields) return '';
  return entry.fields
    .filter(f => !f.encrypted)
    .map(f => {
      if (f.type === 'table' && Array.isArray(f.rows)) {
        return `${f.label} ${(f.columns || []).join(' ')} ${f.rows.map(r => r.join(' ')).join(' ')}`;
      }
      // Dates are searchable as displayed (dd/mm/yyyy [hh:mm]) and as the stored ISO form.
      if (f.type === 'date' && f.value) return `${f.label} ${f.value} ${formatDateFieldValue(f.value)}`;
      return `${f.label} ${f.value}`;
    })
    .join(' ');
}

function getFieldIcon(type) {
  return FIELD_TYPES[type] ? FIELD_TYPES[type].icon : '?';
}

function getFieldLabel(type) {
  return FIELD_TYPES[type] ? FIELD_TYPES[type].label : type;
}

// A field "has a value" when fully filled:
// - table: at least one cell non-empty;
// - bip39: all selected words filled (a partial phrase is invalid);
// - everything else: non-empty after trimming.
function fieldHasValue(f) {
  if (f.type === 'table') {
    return (f.rows || []).some(r => (r || []).some(c => (c || '').trim().length > 0));
  }
  if (f.type === 'bip39') {
    const words = String(f.value || '').trim().split(/\s+/).filter(Boolean);
    return words.length === f.wordCount;
  }
  // Date with "Include time" ticked: the time is required too (00:00 is a valid time).
  if (f.type === 'date' && f.withTime) return /T\d{2}:\d{2}/.test(String(f.value || ''));
  return (f.value || '').trim().length > 0;
}

// No hard truncation: over-limit content is flagged inline in the entry modal and blocks Save.
// Caps stop huge strings corrupting the UI and the encrypted blob.
// url 2048 = browser cap; email 254 = RFC 5321 limit; multiline 64 KB = long notes/keys.
const ENTRY_NAME_MAX = 255;
const FIELD_LABEL_MAX = 50;
const VALUE_LIMITS = {
  text: 512, numeric: 512, password: 512,
  url: 2048, email: 254, multiline: 65536,
};
const TABLE_CELL_MAX = VALUE_LIMITS.text; // table cells share the single-line cap

// At least one digit plus signs/separators: "12.50", "-40", "1 234,56", "+380 (44) 123-45-67".
const NUMERIC_RE = /^[\p{Nd}\s+\-.,()]*\p{Nd}[\p{Nd}\s+\-.,()]*$/u;
const NUMERIC_ERROR = 'Numbers only: digits, spaces and + - . , ( )';

function fmt(n) { return n.toLocaleString('en-US'); }

function entryNameError(name) {
  const len = String(name || '').trim().length;
  return len > ENTRY_NAME_MAX ? `Max ${fmt(ENTRY_NAME_MAX)} characters (now ${fmt(len)})` : '';
}

function fieldLabelError(label) {
  const len = String(label || '').trim().length;
  return len > FIELD_LABEL_MAX ? `Field name: max ${fmt(FIELD_LABEL_MAX)} characters (now ${fmt(len)})` : '';
}

// Length caps by type + Number format. date/bip39 have no cap; table checks every cell.
function fieldValueError(f) {
  if (!f || !f.type) return '';
  if (f.type === 'numeric') {
    const v = String(f.value ?? '');
    if (v.trim() && !NUMERIC_RE.test(v)) return NUMERIC_ERROR;
  }
  if (f.type === 'table') {
    for (const r of f.rows || []) {
      for (const c of r || []) {
        const len = String(c || '').length;
        if (len > TABLE_CELL_MAX) return `Max ${fmt(TABLE_CELL_MAX)} characters per cell (now ${fmt(len)})`;
      }
    }
    return '';
  }
  const limit = VALUE_LIMITS[f.type];
  if (!limit) return '';
  const len = String(f.value || '').length;
  return len > limit ? `Max ${fmt(limit)} characters (now ${fmt(len)})` : '';
}

// Valid date: "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm", a real calendar date (no 2026-02-31),
// hour ≤ 23 and minute ≤ 59. Empty, partial ("14:30") or out-of-range values fail.
function isValidDateValue(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(v || '').trim());
  if (!m) return false;
  const y = +m[1], mo = +m[2], da = +m[3];
  const d = new Date(y, mo - 1, da); // use local time; a rollover (e.g. Feb 31 → Mar 3) fails the round-trip below
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return false;
  if (m[4] !== undefined && (+m[4] > 23 || +m[5] > 59)) return false;
  return true;
}

export { FIELD_TYPES, FIELD_TYPE_KEYS, PREVIEWABLE_TYPES, normalizeLabel, createField, getSearchableText, getFieldIcon, getFieldLabel, fieldHasValue, entryNameError, fieldLabelError, fieldValueError, isValidDateValue, ENTRY_NAME_MAX, VALUE_LIMITS };
