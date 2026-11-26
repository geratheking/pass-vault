import { SECRET_ALPHABET, SECRET_LENGTH, validateSecret, normalizeSecret } from '../../shared/secrets.js';
import { getSecretPanelMode } from '../state.js';

function updateSecretCounter(raw) {
  const el = document.getElementById('secret-counter');
  if (!el) return;
  const count = Math.min(normalizeSecret(raw).split('').filter(c => SECRET_ALPHABET.includes(c)).length, SECRET_LENGTH);
  el.textContent = `${count}/${SECRET_LENGTH}`;
}

function updateSecretContinueState() {
  const checked = document.getElementById('secret-saved-check').checked;
  let secretOk = true;
  if (getSecretPanelMode() === 'custom') {
    secretOk = validateSecret(document.getElementById('custom-secret-key-input').value).valid;
  }
  document.getElementById('secret-continue-btn').disabled = !checked || !secretOk;
}

// The "I saved the key" check belongs to one specific key. Any key change (Another key,
// Random/Custom, editing) must untick it, or Continue stays enabled for a key the
// user never saved, which means permanent lock-out.
function resetSecretSavedCheck() {
  const cb = document.getElementById('secret-saved-check');
  if (cb) cb.checked = false;
  updateSecretContinueState();
}

export { updateSecretCounter, updateSecretContinueState, resetSecretSavedCheck };
