// Row-rendering helpers shared by the vault and the iOS viewer: no live DOM, no STATE. They
// return HTML strings / display values, so both apps render the same data the same way.
import { escHtml, escAttr, formatDateFieldValue, parseDateValue } from '../utils.js';

// Date fields render as dd/mm/yyyy (+ hh:mm when a time is stored), like the view modal.
// Other types show the raw value.
export function previewValue(f) {
  if (!f || f.value == null) return '';
  const val = String(f.value);
  if (f.type === 'date') {
    if (parseDateValue(val)) return formatDateFieldValue(val);
  }
  return val;
}

// More than 2 tags: show the first two + "+N"; hovering "+N" lists the hidden tags.
const MAX_VISIBLE_TAGS = 2;

export function renderTagsCell(tags) {
  if (!tags.length) return '';
  if (tags.length <= MAX_VISIBLE_TAGS) {
    return tags.map(t => `<span class="tag">${escHtml(t)}</span>`).join('');
  }
  const visible = tags.slice(0, MAX_VISIBLE_TAGS);
  const hidden = tags.slice(MAX_VISIBLE_TAGS);
  const tip = hidden.map(t => escHtml(t)).join('\n');
  return visible.map(t => `<span class="tag">${escHtml(t)}</span>`).join('')
    + `<span class="tag tag-more" data-tip="${escAttr(tip)}">+${hidden.length}</span>`;
}
