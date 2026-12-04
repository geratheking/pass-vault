/* Shared helpers for the field editors (scalar, multiline, ...).
   Plain DOM code with no STATE import, so any editor module can use them. */

import { toast } from '../../../shared/utils.js';

// One-line inputs lose line breaks on paste: warn. Leading/trailing breaks don't count.
function warnOnMultilinePaste(input) {
  input.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    if (/[\r\n]/.test(text.replace(/^[\r\n]+|[\r\n]+$/g, ''))) {
      toast('The pasted text has several lines, but this is a one-line field: the line breaks were not kept. ' +
        'Use a Multi-line field for keys and lists.', 'info', { duration: 8000 });
    }
  });
}

// Placeholder text: "<EntityName> <field name>", with the field name lowercased.
// Example: entity "Gmail" + label "Login" → "Gmail login".
// The caller passes the entity name (the entry modal's name input).
function computePlaceholder(entityName, field) {
  const name = (entityName || '').trim();
  const label = (field.label || '').trim();
  if (!label) return '';
  const lowerLabel = label.toLowerCase();
  return name ? `${name} ${lowerLabel}` : lowerLabel;
}

function updateFieldPlaceholder(entityName, field, row) {
  const valueInput = row.querySelector('.field-value-input');
  if (!valueInput) return;
  if ((valueInput.value || '').trim().length > 0) return;
  valueInput.placeholder = computePlaceholder(entityName, field);
}

// Create a 👁/🙈 toggle button. This helper owns the button, its icon, and the
// click wiring. The caller owns the masking itself (type switch / blur / API).
//   className        - button class ('toggle-vis' | 'field-eye-btn' | 'bip39-eye')
//   title            - tooltip (optional)
//   getMasked()      - current masked state
//   setMasked(on)    - apply the masking
//   hideWhenUnmasked - hide the eye when unmasked, not just swap the icon
//   tabIndex         - default -1 (the entry modal sets its own)
// Returns { btn, setMasked }. btn goes in the DOM; setMasked(on) is called by
// the Encrypted checkbox and for the initial state.
function createEyeToggle({ className, title, getMasked, setMasked, hideWhenUnmasked = false, tabIndex = -1 }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.tabIndex = tabIndex;
  btn.className = className;
  if (title) btn.title = title;
  const syncIcon = () => { btn.textContent = getMasked() ? '👁' : '🙈'; };
  syncIcon();
  btn.addEventListener('click', () => { setMasked(!getMasked()); syncIcon(); });
  const apply = (on) => {
    setMasked(on);
    syncIcon();
    if (hideWhenUnmasked) btn.style.display = getMasked() ? '' : 'none';
  };
  return { btn, setMasked: apply };
}

// Returns setMasked(on): masked = type=password, unmasked = original type.
function attachScalarMasking(input, originalType, wrapEl) {
  const pwWrap = document.createElement('div');
  pwWrap.className = 'password-field';
  const { btn, setMasked } = createEyeToggle({
    className: 'toggle-vis',
    title: 'Show / hide value',
    getMasked: () => input.type === 'password',
    setMasked: (on) => { input.type = on ? 'password' : originalType; },
    hideWhenUnmasked: true,
  });
  pwWrap.appendChild(input);
  pwWrap.appendChild(btn);
  wrapEl.appendChild(pwWrap);
  return setMasked;
}

export { computePlaceholder, updateFieldPlaceholder, createEyeToggle, attachScalarMasking, warnOnMultilinePaste };
