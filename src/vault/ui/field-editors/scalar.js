import { computePlaceholder, attachScalarMasking } from './shared.js';

/* Scalar editor: text / url / email. Also the fallback for unknown types. */

function renderScalarEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const originalType = field.type === 'url' ? 'url' : (field.type === 'email' ? 'email' : 'text');
  const inp = document.createElement('input');
  inp.type = originalType;
  inp.className = 'input field-value-input';
  inp.value = field.value;
  inp.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  inp.addEventListener('input', (e) => { field.value = e.target.value; api.onValueChange(); });
  const setMasked = attachScalarMasking(inp, originalType, valueWrap);
  if (field.encrypted) setMasked(true);
  return setMasked;
}

export { renderScalarEditor };
