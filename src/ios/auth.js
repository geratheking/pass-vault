import { openVault } from '../shared/vault-open.js';
import { formatSecretLive } from '../shared/secrets.js';
import { toast } from '../shared/utils.js';
import { defaultViewState } from '../shared/state-defaults.js';
import { STATE } from './state.js';
import { showScreen } from './screens.js';
import { showApp } from './ui/app-ui.js';
import { closeViewModal } from './ui/view-entry.js';
import { startAutoLock, stopAutoLock } from './session.js';
import { DEFAULT_SETTINGS } from '../shared/crypto.js';
import { enforceSingleFolder } from '../vault/core/folder-membership.js';

function resetViewState() {
  Object.assign(STATE, defaultViewState());
}

// Format the secret key as the user types: uppercase, no spaces/dashes, max 20 chars, groups of 4.
function onUnlockSecretKeyInput() {
  const input = document.getElementById('secret-key');
  if (!input) return;
  input.value = formatSecretLive(input.value);
}

async function handleUnlock() {
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  const password = document.getElementById('master-password').value;
  const secret = document.getElementById('secret-key').value;

  if (!password.trim()) { errEl.textContent = 'Enter master password'; return; }

  const btn = document.getElementById('unlock-btn');
  btn.disabled = true;
  btn.textContent = 'Verifying…';

  try {
    // Don't validate the key here: a wrong key just fails decryption, with one generic error.
    const { payload } = await openVault(STATE.blob, { password, secret });
    STATE.entries = Array.isArray(payload.entries) ? payload.entries : [];
    STATE.folders = enforceSingleFolder(Array.isArray(payload._folders) ? payload._folders : []);
    document.getElementById('master-password').value = '';
    document.getElementById('secret-key').value = '';
    resetViewState();
    showApp();
    const settings = payload.settings || {};
    startAutoLock(Number(settings.timeout ?? DEFAULT_SETTINGS.timeout) || 0, lockViewer);
    toast('Vault unlocked', 'success');
  } catch {
    errEl.textContent = 'Wrong master password or secret key';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Unlock';
  }
}

function clearDecrypted() {
  stopAutoLock();
  STATE.entries = [];
  STATE.folders = [];
  resetViewState();
  const clearValue = (id) => { const el = document.getElementById(id); if (el) el.value = ''; };
  ['search-input', 'master-password', 'secret-key', 'adv-date-from', 'adv-date-to'].forEach(clearValue);
  ['entries-list', 'folder-chips', 'tags-filter-chips', 'view-settings-chips', 'adv-fields-checks', 'page-numbers']
    .forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = ''; });
  closeViewModal();
}

// Auto-lock: keep the loaded file, go back to the unlock screen.
function lockViewer() {
  clearDecrypted();
  showScreen('unlock-screen');
  toast('Locked', 'info');
}

function resetAll() {
  clearDecrypted();
  STATE.blob = null;
  STATE.fileName = '';
  const el = document.getElementById('file-input');
  if (el) el.value = '';
  showScreen('file-screen');
}

export { handleUnlock, resetAll, lockViewer, onUnlockSecretKeyInput };
