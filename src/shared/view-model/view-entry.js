// Shared entry-detail (view) renderer for the vault and the iOS viewer: every field type (incl.
// table + BIP-39), sensitive masking with reveal, copy (table as TSV, tags comma-separated),
// URL fields as clickable links. The caller keeps app-specific bits (edit/delete, opening the modal).
import { escHtml, escAttr, copyText, formatDateTime, formatDateFieldValue, parseDateValue } from '../utils.js';
import { getFieldLabel } from '../../vault/core/fields.js';

function buildTableHtml(f) {
  const cols = f.columns || [];
  const rows = f.rows || [];
  const head = `<tr>${cols.map(c => `<th>${escHtml(c)}</th>`).join('')}</tr>`;
  const body = rows.map(r => `<tr>${cols.map((_, ci) => `<td>${escHtml(r[ci] || '')}</td>`).join('')}</tr>`).join('');
  return `<table class="view-table">${head}${body}</table>`;
}

// Normalize a URL-field value for <a href>: bare domains get https://. Values that already
// carry a scheme are kept as-is (never "https://https://"). "host:port" without a scheme → https.
function normalizeUrlHref(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^(https?|ftps?|wss?|mailto|tel):/i.test(s)) return s;
  return 'https://' + s;
}

// Table copy is tab-separated (header row + data rows), ready to paste into a spreadsheet.
// Literal tabs inside cells become spaces so the grid stays intact.
function serializeTableTSV(f) {
  const clean = v => String(v ?? '').replace(/\t/g, ' ');
  const cols = f.columns || [];
  const lines = [cols.map(clean).join('\t')];
  (f.rows || []).forEach(r => lines.push((r || []).map(clean).join('\t')));
  return lines.join('\n');
}

const MASK_HTML = '<span class="masked-placeholder" aria-label="Hidden value">••••••••</span>';
const hiddenValues = new Map(); // valId → the real inner HTML of a sensitive value (current view only)

export function toggleReveal(btn) {
  const id = btn?.dataset.target;
  const el = id && document.getElementById(id);
  if (!el || !hiddenValues.has(id)) return;
  const show = !el.classList.contains('revealed');
  el.innerHTML = show ? hiddenValues.get(id) : MASK_HTML;
  el.classList.toggle('revealed', show);
  btn.textContent = show ? '🙈' : '👁';
}

export function clearHiddenValues() {
  hiddenValues.clear();
}

export function renderEntryView(entry) {
  const titleEl = document.getElementById('view-title');
  titleEl.textContent = entry.name || 'Untitled';
  titleEl.title = entry.name || ''; // the full name, shown when the title is clamped
  const body = document.getElementById('view-body');

  const fields = [];

  entry.fields.forEach(f => {
    if (f.type === 'table') {
      fields.push({ label: f.label || getFieldLabel(f.type), value: buildTableHtml(f), copy: true, copyText: serializeTableTSV(f), html: true });
      return;
    }
    let displayValue = f.value || '-';
    if (f.type === 'date' && f.value) {
      if (parseDateValue(f.value)) displayValue = formatDateFieldValue(f.value);
    }
    const linkHref = (f.type === 'url' && f.value) ? normalizeUrlHref(f.value) : null;
    if (linkHref) displayValue = linkHref;
    fields.push({
      label: f.label || getFieldLabel(f.type),
      value: displayValue,
      copy: !!f.value, // every value type gets a copy button, multiline included
      sensitive: !!f.encrypted && !!f.value,
      multiline: f.type === 'multiline',
      link: linkHref,
      // Sensitive values are not in the DOM while hidden, so copy must not read the DOM.
      copyText: (f.encrypted && f.value) ? String(displayValue) : undefined,
    });
  });

  if (entry.tags && entry.tags.length) {
    // Comma-separated, so pasting into another entry's tag input applies them all at once.
    fields.push({ label: 'Tags', value: entry.tags.map(t => escHtml(t)).join(' '), copy: true, copyText: entry.tags.join(', '), html: true });
  }
  fields.push({ label: 'Created', value: entry.createdAt ? formatDateTime(new Date(entry.createdAt)) : '-', copy: false, muted: true });
  fields.push({ label: 'Modified', value: entry.updatedAt ? formatDateTime(new Date(entry.updatedAt)) : '-', copy: false, muted: true });

  hiddenValues.clear();
  body.innerHTML = fields.map((f, i) => {
    const valId = `view-val-${i}`;
    let inner;
    if (f.html) inner = f.value;
    else if (f.link) {
      inner = `<a class="view-link" href="${escAttr(f.link)}" target="_blank" rel="noopener noreferrer">${escHtml(f.value)}</a>`;
    } else {
      inner = escHtml(f.value);
    }
    // Sensitive values stay out of the page while hidden: the DOM holds only a placeholder, and the
    // real markup waits in memory until 👁 (toggleReveal). Select-all / screen readers / "Save page
    // as" can't pick the value up; 📋 copies from memory.
    if (f.sensitive) {
      hiddenValues.set(valId, inner);
      inner = MASK_HTML;
    }
    const valClass = f.multiline ? 'view-value-multiline' : (f.muted ? 'view-value-muted' : '');
    const spanClass = f.sensitive ? ' class="masked-sensitive"' : '';
    const revealBtn = f.sensitive
      ? `<button type="button" class="reveal-btn" data-action="reveal" data-target="${valId}" title="Show / hide">👁</button>`
      : '';
    const copyBtn = f.copy
      ? `<button type="button" class="copy-btn" data-copy-target="${valId}" title="Copy">📋</button>`
      : '';
    const actions = (revealBtn || copyBtn) ? `<div class="view-value-actions">${revealBtn}${copyBtn}</div>` : '';
    return `<div class="view-field"><div class="view-label">${escHtml(f.label)}</div>
      <div class="view-value ${valClass}"><span id="${valId}"${spanClass}>${inner}</span>${actions}</div></div>`;
  }).join('');

  // Copy: use the field's own copy text when provided (table TSV, comma-separated tags), otherwise
  // what is displayed (multiline keeps its newlines via textContent).
  fields.forEach((f, i) => {
    if (!f.copy) return;
    const btn = body.querySelector(`[data-copy-target="view-val-${i}"]`);
    if (!btn) return;
    btn.addEventListener('click', () => {
      const el = document.getElementById(`view-val-${i}`);
      copyText(f.copyText || (el ? el.textContent : ''));
    });
  });
}
