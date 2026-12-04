import { openVault } from '../../shared/vault-open.js';
import {
  formatSecretLive, vaultRequiresSecret, generateUserSecret
} from '../../shared/secrets.js';
import { toast } from '../../shared/utils.js';
import { defaultViewState } from '../../shared/state-defaults.js';
import { STATE, setPendingCreate, setPendingNewSecret, getSessionTimer, setSessionTimer,
  setSecretPanelMode as setSecretPanelModeState, getSecretPanelMode } from '../state.js';
import { loadVaultBlob, isVaultDamaged, applyVaultPayload, clearSessionKey, whenVaultIdle } from '../io/vault-io.js';
import { settleConfirm } from '../dialogs/confirm.js';
import { showApp, clearSensitiveFields } from '../ui/app-ui.js';
import { applySettingsToUI } from '../ui/settings-ui.js';
import { updateSecretCounter, updateSecretContinueState } from '../ui/secret-ui.js';
import { closeEntryModal, closeEntryView } from '../actions/entries.js';
import { closeFolderModal, closeFolderDeleteModal, setFolderSearch } from '../ui/folders.js';
import { closeImportModal } from '../io/import-export.js';

function getLoginCredentials() {
  const confirmEl = document.getElementById('confirm-password');
  return {
    password: document.getElementById('master-password').value,
    secret: document.getElementById('secret-key').value,
    confirmPassword: confirmEl ? confirmEl.value : ''
  };
}

function clearLoginFields() {
  document.getElementById('master-password').value = '';
  document.getElementById('secret-key').value = '';
  const confirmEl = document.getElementById('confirm-password');
  if (confirmEl) confirmEl.value = '';
  const confirmErr = document.getElementById('confirm-pw-error');
  if (confirmErr) { confirmErr.textContent = ''; confirmErr.style.color = ''; }
  // Reset the counter/error so a stale length from the last attempt isn't shown after lock.
  updateMasterPasswordUI();
}

function updateLoginUI() {
  const damaged = isVaultDamaged();
  document.getElementById('login-form').classList.toggle('hidden', damaged);
  const hintEl = document.getElementById('login-hint');
  hintEl.classList.toggle('login-damaged', damaged);
  if (damaged) {
    hintEl.textContent = 'This vault file is damaged: its encrypted data can\'t be read. Nothing was changed. ' +
      'Don\'t save over it - keep this file and open a backup copy of your vault instead.';
    return;
  }

  const blob = loadVaultBlob();
  const secretGroup = document.getElementById('secret-key-group');
  const needsSecret = blob && vaultRequiresSecret(blob);
  secretGroup.style.display = needsSecret ? 'block' : 'none';

  // Confirm-password only makes sense when creating a new vault (no blob yet).
  const confirmGroup = document.getElementById('confirm-pw-group');
  if (confirmGroup) confirmGroup.style.display = blob ? 'none' : 'block';

  const btns = document.getElementById('login-buttons');
  const hint = document.getElementById('login-hint');

  if (!blob) {
    document.getElementById('master-password').placeholder = "Min. 8 characters";
    if (btns) btns.innerHTML =
      '<button class="btn btn-primary" data-action="create-vault">Create Vault</button>';
    if (hint) hint.innerHTML =
      'Use this file to create your encrypted version.<br>Follow 3 easy steps:<br>' +
      '1) Enter your master password<br>' +
      '2) Generate or enter your own secret<br>' +
      '3) Save your vault file when asked - that file is now your Offline Data Vault.<br>' +
      'Later changes are saved with <b>«💾 Save File»</b> (not the browser\'s own "Save as", which can write decrypted data to disk).';
  } else {
    // A user vault (has data) shows Login only. The Create button is for the master file only.
    if (btns) btns.innerHTML =
      '<button class="btn btn-primary" data-action="login">Login</button>';
    // Replace the create instructions, which would linger after creating + locking in the same tab.
    if (hint) hint.textContent = 'Enter your master password and secret key to unlock this vault.';
    document.getElementById('master-password').placeholder = "";
  }
}

async function unlockWithCredentials(password, secret) {
  // No char/length validation at login: a wrong key just fails decryption, so a guesser gets no hints.
  applyVaultPayload(await openVault(loadVaultBlob(), { password, secret }));
  applySettingsToUI();
}

async function handleCreateVault() {
  if (READONLY) { toast('View mode: vault creation is only available on desktop', 'info'); return; }
  if (loadVaultBlob() || isVaultDamaged()) return; // create is for the empty master file only

  const { password, confirmPassword } = getLoginCredentials();
  if (!password.trim()) { toast('Enter master password', 'error'); return; }
  if (/\s/.test(password)) { toast('Spaces are not allowed in the password', 'error'); return; }
  if (password.length < 8) { toast('Minimum 8 characters', 'error'); return; }

  // Create is master-file only, so the confirm field is always shown; require an exact match.
  if (!confirmPassword) { toast('Please confirm your password', 'error'); return; }
  if (password !== confirmPassword) {
    const confirmErr = document.getElementById('confirm-pw-error');
    if (confirmErr) confirmErr.textContent = 'Passwords do not match';
    toast('Passwords do not match', 'error');
    return;
  }

  setPendingCreate({ password });
  setSecretPanelMode('random');
  const generatedSecret = generateUserSecret();
  setPendingNewSecret(generatedSecret);
  document.getElementById('new-secret-display').textContent = generatedSecret;
  document.getElementById('custom-secret-key-input').value = '';
  document.getElementById('custom-secret-key-input').dataset.lastValue = '';
  document.getElementById('secret-validation-msg').textContent = '';
  updateSecretCounter('');
  document.getElementById('secret-saved-check').checked = false;
  updateSecretContinueState();
  document.getElementById('secret-setup-modal').classList.add('active');
}

function setSecretPanelMode(mode) {
  const changed = getSecretPanelMode() !== mode;
  setSecretPanelModeState(mode);
  if (changed) {
    const cb = document.getElementById('secret-saved-check');
    if (cb) cb.checked = false; // a different key is now active, so ask the user to confirm they saved it
  }
  document.getElementById('random-secret-key-panel').style.display = mode === 'random' ? 'block' : 'none';
  document.getElementById('custom-secret-key-panel').style.display = mode === 'custom' ? 'block' : 'none';
  document.getElementById('secret-mode-random').classList.toggle('active', mode === 'random');
  document.getElementById('secret-mode-custom').classList.toggle('active', mode === 'custom');
  if (mode === 'custom') updateSecretCounter(document.getElementById('custom-secret-key-input').value);
  updateSecretContinueState();
}

function onLoginSecretKeyInput() {
  const input = document.getElementById('secret-key');
  if (!input) return;
  input.value = formatSecretLive(input.value);
}

function updateMasterPasswordUI() {
  const input = document.getElementById('master-password');
  const counter = document.getElementById('mp-counter');
  const errEl = document.getElementById('mp-error');
  if (!input) return;
  const pw = input.value;
  const len = pw.length;
  if (counter) {
    const ok = len >= 8;
    counter.textContent = ok ? `${len}` : `${len}/8`;
    counter.style.color = ok ? 'var(--success)' : 'var(--text3)';
  }
  if (errEl) errEl.textContent = /\s/.test(pw) ? 'Spaces are not allowed in the password' : '';
  updateConfirmMatch();
}

function updateConfirmMatch() {
  const input = document.getElementById('confirm-password');
  const errEl = document.getElementById('confirm-pw-error');
  if (!input || !errEl) return;
  const val = input.value;
  if (!val) { errEl.textContent = ''; errEl.style.color = ''; return; }
  const match = val === document.getElementById('master-password').value;
  errEl.textContent = match ? '✓ Matches' : 'Passwords do not match';
  errEl.style.color = match ? 'var(--success)' : '';
}

function backToLogin() {
  document.getElementById('secret-setup-modal').classList.remove('active');
}

async function handleLogin() {
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  const { password, secret } = getLoginCredentials();
  if (!password.trim()) { toast('Enter master password', 'error'); return; }
  if (!loadVaultBlob()) { toast('Vault not found. Click «Create»', 'error'); return; }

  const btn = document.querySelector('#login-buttons .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Verifying…'; }
  try {
    await unlockWithCredentials(password, secret);
    clearLoginFields();
    showApp();
    toast('Welcome', 'success');
  } catch {
    // Always one generic message: never say why it failed, so a guesser gets no hints.
    const msg = 'Wrong master password or secret key';
    errEl.textContent = msg;
    toast(msg, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Login'; }
  }
}

// Anything built from decrypted data (names, tags, folder names, field labels) must not
// survive a lock in the hidden app screen.
const DECRYPTED_CONTAINERS = [
  'entries-list', 'entries-head', 'tags-filter-chips', 'view-settings-chips', 'adv-fields-checks',
  'folder-list-container', 'folder-assign-results', 'folder-entries-area', 'folder-tag-select',
  'batch-move-select', 'import-message',
];
const DECRYPTED_INPUTS = [
  'search-input', 'tag-search-input', 'folder-search-input', 'entry-name', 'tags-input',
  'folder-name-input', 'folder-assign-search', 'adv-date-from', 'adv-date-to',
];

// Dialog texts that may hold entry / folder names.
const DECRYPTED_TEXTS = {
  'entry-modal-title': 'New Entry', 'view-title': 'View', 'mp-message': '', 'folder-delete-title': 'Delete folder',
};

function clearDecryptedDom() {
  DECRYPTED_CONTAINERS.forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = ''; });
  DECRYPTED_INPUTS.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  Object.entries(DECRYPTED_TEXTS).forEach(([id, text]) => {
    const el = document.getElementById(id);
    if (el) { el.textContent = text; el.removeAttribute('title'); }
  });
  // Entry-modal tag chips sit next to the tag input in #tags-container; remove only the chips.
  document.querySelectorAll('#tags-container .tag').forEach(t => t.remove());
  const title = document.getElementById('page-title');
  if (title) title.textContent = 'All entries';
}

let locking = null;

// Hide the UI now, let a running save finish, then wipe. Wiping first would lose that save
// and let it re-render decrypted entries after the lock.
function handleLogout() {
  if (locking) return locking;
  if (getSessionTimer()) clearInterval(getSessionTimer());
  setSessionTimer(null);
  document.body.classList.add('vault-locking');
  locking = whenVaultIdle().then(() => {
    try {
      wipeAndShowLogin();
    } finally {
      document.body.classList.remove('vault-locking');
      locking = null;
    }
  });
  return locking;
}

function wipeAndShowLogin() {
  // Don't reset dirty here: the in-DOM blob may be newer than the file on disk, so
  // beforeunload must keep warning if the tab closes after logout.
  STATE.keyMaterial = null;
  clearSessionKey();
  STATE.entries = [];
  STATE.folders = [];
  STATE.selectedIds = [];
  STATE.currentFields = [];
  STATE.currentTags = [];
  STATE.pendingImportEntries = null;
  STATE.pendingImportFolders = null;
  Object.assign(STATE, defaultViewState());
  // Close modals via their own close paths so editor DOM (BIP-39 words, table cells,
  // folder copy) is torn down, not just hidden, before the login screen shows.
  closeEntryModal();
  closeEntryView();
  if (FEATURE_FOLDERS) { closeFolderModal(); closeFolderDeleteModal(); setFolderSearch(''); }
  if (FEATURE_IMPORTEXPORT) closeImportModal();
  settleConfirm(false); // an open confirm counts as "Cancel"
  document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
  clearSensitiveFields();
  clearLoginFields();
  clearDecryptedDom();
  const errEl = document.getElementById('login-error');
  if (errEl) errEl.textContent = '';
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
  if (getSessionTimer()) clearInterval(getSessionTimer());
  setSessionTimer(null);
  updateLoginUI();
}

export { clearLoginFields, onLoginSecretKeyInput, updateLoginUI, unlockWithCredentials, handleCreateVault, handleLogin, handleLogout, setSecretPanelMode, updateMasterPasswordUI, updateConfirmMatch, backToLogin };
