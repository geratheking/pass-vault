// Advanced-search field picker HTML, shared by vault and iOS.
import { escHtml, escAttr } from '../utils.js';

function fieldRow(key, label, checked) {
  return `<label title="${escAttr(label)}"><input type="checkbox" value="${escAttr(key)}" ${checked ? 'checked' : ''}
    data-change="adv-field" data-label="${escAttr(key)}"><span>${escHtml(label)}</span></label>`;
}

const empty = (text) => `<p class="adv-fields-empty">${escHtml(text)}</p>`;

// labels: [{key, label}] sorted by label; selectedKeys: normalized keys; query: filter text.
export function advFieldListsHtml(labels, selectedKeys, query) {
  const selected = new Set(selectedKeys);
  const q = (query || '').trim().toLowerCase();
  const available = labels.filter(l => !selected.has(l.key) && (!q || l.label.toLowerCase().includes(q)));
  const labelByKey = new Map(labels.map(l => [l.key, l.label]));
  // Keep selected fields that no entry has any more, so they can be removed.
  const picked = selectedKeys
    .map(key => ({ key, label: labelByKey.get(key) || key }))
    .sort((a, b) => a.label.localeCompare(b.label));

  let availableHtml;
  if (available.length) availableHtml = available.map(l => fieldRow(l.key, l.label, false)).join('');
  else if (q) availableHtml = empty('No fields match');
  else availableHtml = empty(labels.length ? 'All fields are selected' : 'No fields yet');

  return {
    available: availableHtml,
    selected: picked.length
      ? picked.map(l => fieldRow(l.key, l.label, true)).join('')
      : empty('None: search looks in all fields'),
    selectedCount: picked.length,
  };
}
