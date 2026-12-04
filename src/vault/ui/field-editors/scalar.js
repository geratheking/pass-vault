import { computePlaceholder, attachScalarMasking, warnOnMultilinePaste } from './shared.js';

/* Scalar editor: text / url / email, and the fallback for unknown types.
   Always type="text": type="email"/"url" let the browser rewrite the value (punycode, trimming).
   inputmode still gives the right mobile keyboard. */

const INPUT_MODE = { url: 'url', email: 'email' };

function renderScalarEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const inp = document.createElement('input');
  inp.type = 'text';
  if (INPUT_MODE[field.type]) {
    inp.inputMode = INPUT_MODE[field.type];
    inp.setAttribute('autocapitalize', 'off');
    inp.spellcheck = false;
  }
  inp.className = 'input field-value-input';
  inp.value = field.value;
  inp.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  inp.addEventListener('input', (e) => { field.value = e.target.value; api.onValueChange(); });
  warnOnMultilinePaste(inp);
  const setMasked = attachScalarMasking(inp, 'text', valueWrap);
  if (field.encrypted) setMasked(true);
  return setMasked;
}

export { renderScalarEditor };
