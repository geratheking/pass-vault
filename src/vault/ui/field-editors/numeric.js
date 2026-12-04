import { computePlaceholder, attachScalarMasking, warnOnMultilinePaste } from './shared.js';

/* Number editor: stored exactly as typed; invalid input blocks Save (fieldValueError). */

function renderNumericEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.inputMode = 'numeric';
  inp.className = 'input field-value-input';
  inp.value = field.value;
  inp.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  inp.addEventListener('input', (e) => { field.value = e.target.value; api.onValueChange(); });
  warnOnMultilinePaste(inp);
  const setMasked = attachScalarMasking(inp, 'text', valueWrap);
  if (field.encrypted) setMasked(true);
  return setMasked;
}

export { renderNumericEditor };
