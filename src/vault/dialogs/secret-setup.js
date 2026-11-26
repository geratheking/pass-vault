import { validateSecret, generateUserSecret, formatSecretLive } from '../../shared/secrets.js';
import { CRYPTO, DEFAULT_SETTINGS } from '../../shared/crypto.js';
import { toast, escHtml, copyText } from '../../shared/utils.js';
import { STATE, setPendingNewSecret, getPendingNewSecret, getSecretPanelMode,
  setPendingCreate, getPendingCreate, getFileHandle } from '../state.js';
import { writeFullVault, saveVaultFile, getSuggestedName } from '../io/vault-io.js';
import { showApp } from '../ui/app-ui.js';
import { updateSecretCounter, updateSecretContinueState, resetSecretSavedCheck } from '../ui/secret-ui.js';
import { clearLoginFields } from '../auth/auth.js';

function regenerateSecret() {
  setPendingNewSecret(generateUserSecret());
  document.getElementById('new-secret-display').textContent = getPendingNewSecret();
  resetSecretSavedCheck();
}

function copyNewSecret() {
  const secret = getSecretPanelMode() === 'custom'
    ? validateSecret(document.getElementById('custom-secret-key-input').value).formatted
    : getPendingNewSecret();
  if (secret) copyText(secret);
}

function onCustomSecretKeyInput() {
  const input = document.getElementById('custom-secret-key-input');
  const msg = document.getElementById('secret-validation-msg');
  const original = input.value;
  const before = input.dataset.lastValue || '';
  input.value = formatSecretLive(original); // cap at 20 chars, spaces per 4; invalid chars stay visible
  if (input.value !== before) { input.dataset.lastValue = input.value; resetSecretSavedCheck(); }
  updateSecretCounter(input.value);
  // Invalid chars remain in the input, so validate the live value directly.
  const check = validateSecret(input.value);
  msg.textContent = check.reason === 'char' ? check.error : ''; // length is conveyed by the counter
  updateSecretContinueState();
}

async function finishVaultCreate() {
  if (!getPendingCreate()) return;
  let secret;
  if (getSecretPanelMode() === 'custom') {
    const check = validateSecret(document.getElementById('custom-secret-key-input').value);
    if (!check.valid) { toast(check.error, 'error'); return; }
    secret = check.formatted;
  } else {
    if (!getPendingNewSecret()) return;
    secret = getPendingNewSecret();
  }
  try {
    STATE.settings = { ...DEFAULT_SETTINGS };
    STATE.vaultUsesSecret = true;
    STATE.keyMaterial = await CRYPTO.importKeyMaterial(getPendingCreate().password, secret);
    await writeFullVault([]);
    document.getElementById('secret-setup-modal').classList.remove('active');
    clearLoginFields();
    setPendingCreate(null);
    setPendingNewSecret(null);

    // Fresh vault: go through the Save-As picker (or download fallback).
    const status = await saveVaultFile({ firstSave: true });
    if (status === 'downloaded') {
      // The download is the saved file, not "unsaved changes" (the pill would contradict the guide).
      showApp();
      showFirstSaveGuide('downloaded');
    } else {
      showApp();
      showFirstSaveGuide(status === 'saved' ? 'saved' : 'pending');
    }
  } catch (err) {
    console.error('Vault creation failed:', err);
    toast('Error creating vault: ' + (err.message || err), 'error');
  }
}

function showFirstSaveGuide(status) {
  const title = document.getElementById('first-save-title');
  const msg = document.getElementById('first-save-msg');
  const footer = document.getElementById('first-save-footer');
  if (status === 'saved') {
    title.textContent = '✅ Vault created and saved';
    msg.innerHTML = `File <b>${escHtml((getFileHandle() && getFileHandle().name) || 'vault.html')}</b><br><br>` +
      `This file is linked to this browser tab - while linked, changes are <b>saved automatically</b> (you can also click «💾 Save File»).<br><br>` +
      `🔑 Secret key cannot be recovered, make sure you saved it.`;
    footer.innerHTML = '<button class="btn btn-primary" data-action="first-save-close">Start</button>';
  } else if (status === 'downloaded') {
    const dlName = getSuggestedName();
    title.textContent = '📥 File downloaded';
    msg.innerHTML = `File <b>${escHtml(dlName)}</b> downloaded to your downloads folder.<br><br>` +
      `You can add and edit entries right here. When you click <b>«💾 Save File»</b> ` +
      `an updated file will be downloaded - replace the previous one.<br><br>` +
      `For direct saving without download, open the file in Chrome/Edge.<br><br>` +
      `🔑 Store the secret key separately from the file - without it, data cannot be recovered.`;
    footer.innerHTML = '<button class="btn btn-primary" data-action="first-save-close">Start</button>';
  } else {
    title.textContent = '⚠️ File not yet saved';
    msg.innerHTML = `Vault created in memory, but <b>not written to disk</b>.<br><br>` +
      `Click <b>«💾 Save File»</b>, or data will be lost when you close the tab.`;
    footer.innerHTML = '<button class="btn btn-primary" data-action="first-save-close">Got it</button>';
  }
  document.getElementById('first-save-modal').classList.add('active');
}

function closeFirstSaveModal() {
  document.getElementById('first-save-modal').classList.remove('active');
}

export { regenerateSecret, copyNewSecret, onCustomSecretKeyInput, finishVaultCreate, closeFirstSaveModal };
