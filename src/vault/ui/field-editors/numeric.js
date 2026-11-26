import { computePlaceholder, attachScalarMasking } from './shared.js';

function renderNumericEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.inputMode = 'numeric';
  inp.pattern = '[0-9]*';
  inp.className = 'input field-value-input';
  inp.value = field.value;
  inp.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  inp.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/[^0-9]/g, '');
    field.value = e.target.value;
    api.onValueChange();
  });
  const setMasked = attachScalarMasking(inp, 'text', valueWrap);
  if (field.encrypted) setMasked(true);
  return setMasked;
}

export { renderNumericEditor };
