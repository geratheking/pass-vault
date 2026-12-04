import { computePlaceholder, createEyeToggle, warnOnMultilinePaste } from './shared.js';
import { updateStrength } from '../entry-modal.js';

/* No setMasked: the value stays type=password. The "Encrypted" flag only marks
   it sensitive in search/preview. */

function renderPasswordEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  const pwWrap = document.createElement('div');
  pwWrap.className = 'password-field';
  const pwInput = document.createElement('input');
  pwInput.type = 'password';
  pwInput.className = 'input field-value-input';
  pwInput.value = field.value;
  pwInput.placeholder = computePlaceholder(document.getElementById('entry-name')?.value, field);
  pwInput.addEventListener('input', (e) => { field.value = e.target.value; updateStrength(); api.onValueChange(); });
  warnOnMultilinePaste(pwInput);
  pwWrap.appendChild(pwInput);
  const { btn } = createEyeToggle({
    className: 'toggle-vis',
    getMasked: () => pwInput.type === 'password',
    setMasked: (on) => { pwInput.type = on ? 'password' : 'text'; },
  });
  pwWrap.appendChild(btn);
  valueWrap.appendChild(pwWrap);
  const strengthWrap = document.createElement('div');
  strengthWrap.className = 'password-strength';
  const strengthBar = document.createElement('div');
  strengthBar.className = 'password-strength-bar strength-bar-dynamic';
  strengthWrap.appendChild(strengthBar);
  valueWrap.appendChild(strengthWrap);
  return null; // the Encrypted checkbox has no live effect here, so nothing to unmask
}

export { renderPasswordEditor };
