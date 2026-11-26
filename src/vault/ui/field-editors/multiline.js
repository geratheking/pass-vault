import { computePlaceholder, createEyeToggle } from './shared.js';

/* Multiline editor: textarea + eye toggle. Masking blurs the textarea,
   because a textarea can't switch to type=password. */

function renderMultilineEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const ta = document.createElement('textarea');
  ta.className = 'input field-value-input';
  ta.value = field.value;
  ta.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  ta.rows = 3;
  ta.addEventListener('input', (e) => { field.value = e.target.value; api.onValueChange(); });
  const mlWrap = document.createElement('div');
  mlWrap.className = 'password-field multiline-mask-wrap';
  mlWrap.appendChild(ta);
  const { btn, setMasked: setMLMasked } = createEyeToggle({
    className: 'toggle-vis',
    title: 'Show / hide value',
    getMasked: () => ta.classList.contains('field-masked-blur'),
    setMasked: (on) => { ta.classList.toggle('field-masked-blur', on); },
    hideWhenUnmasked: true,
  });
  mlWrap.appendChild(btn);
  setMLMasked(!!field.encrypted);
  valueWrap.appendChild(mlWrap);
  return setMLMasked;
}

export { renderMultilineEditor };
