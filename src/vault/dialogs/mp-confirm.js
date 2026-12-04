import { validateSecret, vaultRequiresSecret } from '../../shared/secrets.js';
import { CRYPTO } from '../../shared/crypto.js';
import { toast } from '../../shared/utils.js';
import { STATE, setPendingMpAction, getPendingMpAction, getFileHandle } from '../state.js';
import { loadVaultBlob, writeFullVault, saveVaultFile, withVaultLock } from '../io/vault-io.js';
import { setSearchQuery } from '../actions/filter-sync.js';

function confirmWithMasterPassword(message, onConfirm) {
  if (DEV) {
    if (confirm(message)) onConfirm();
    return;
  }
  setPendingMpAction(onConfirm);
  document.getElementById('mp-message').textContent = message;
  document.getElementById('mp-input').value = '';
  document.getElementById('mp-secret-input').value = '';
  const needsSecret = vaultRequiresSecret(loadVaultBlob());
  document.getElementById('mp-secret-wrap').classList.toggle('hidden', !needsSecret);
  document.getElementById('mp-modal').classList.add('active');
  setTimeout(() => document.getElementById('mp-input').focus(), 100);
}

function closeMpModal() {
  document.getElementById('mp-modal').classList.remove('active');
  document.getElementById('mp-input').value = '';
  document.getElementById('mp-secret-input').value = '';
  setPendingMpAction(null);
}

async function confirmMpModal() {
  if (DEV) {
    const action = getPendingMpAction();
    closeMpModal();
    if (action) await action();
    return;
  }
  const mp = document.getElementById('mp-input').value;
  if (!mp) { toast('Enter master password', 'error'); return; }
  const secret = document.getElementById('mp-secret-input').value;
  const blob = loadVaultBlob();
  const needsSecret = vaultRequiresSecret(blob);
  if (needsSecret) {
    const check = validateSecret(secret);
    if (!check.valid) { toast(check.error, 'error'); return; }
  }
  try {
    const keyMaterial = await CRYPTO.importKeyMaterial(mp, needsSecret ? secret : null);
    await CRYPTO.decryptPayload(blob, keyMaterial);
    // Grab and clear the action so a double confirm can't run it twice.
    const action = getPendingMpAction();
    setPendingMpAction(null);
    closeMpModal();
    // Locked while the password was being checked: nothing decrypted is left to act on.
    if (!STATE.keyMaterial) return;
    if (action) await action();
  } catch {
    toast('Wrong master password or secret key', 'error');
    // Only clear a field if it still holds the value we just checked, so a delayed error
    // doesn't wipe credentials the user already re-typed for their retry.
    const mpInput = document.getElementById('mp-input');
    const secInput = document.getElementById('mp-secret-input');
    if (mpInput.value === mp) mpInput.value = '';
    if (secInput.value === secret) secInput.value = '';
    mpInput.focus();
  }
}

function changeMasterPassword() {
  if (!STATE.keyMaterial && !DEV) return;
  if (DEV) { toast('Not available in dev mode', 'info'); return; }
  document.getElementById('change-mp-current').value = '';
  document.getElementById('change-mp-secret').value = '';
  document.getElementById('change-mp-new').value = '';
  document.getElementById('change-mp-confirm').value = '';
  document.getElementById('change-mp-error').textContent = '';
  document.getElementById('change-mp-secret-group').style.display = STATE.vaultUsesSecret ? 'block' : 'none';
  document.getElementById('change-mp-modal').classList.add('active');
  setTimeout(() => document.getElementById('change-mp-current').focus(), 100);
}

function closeChangeMpModal() {
  document.getElementById('change-mp-modal').classList.remove('active');
  document.getElementById('change-mp-current').value = '';
  document.getElementById('change-mp-secret').value = '';
  document.getElementById('change-mp-new').value = '';
  document.getElementById('change-mp-confirm').value = '';
}

async function confirmChangeMasterPassword() {
  const errEl = document.getElementById('change-mp-error');
  const currentMp = document.getElementById('change-mp-current').value;
  if (!currentMp) { errEl.textContent = 'Enter current master password'; return; }

  let secret = null;
  if (STATE.vaultUsesSecret) {
    const check = validateSecret(document.getElementById('change-mp-secret').value);
    if (!check.valid) { errEl.textContent = check.error; return; }
    secret = check.normalized;
  }

  const newMp = document.getElementById('change-mp-new').value;
  const confirmMp = document.getElementById('change-mp-confirm').value;
  if (!newMp) { errEl.textContent = 'Enter a new password'; return; }
  if (/\s/.test(newMp)) { errEl.textContent = 'Spaces are not allowed in the password'; return; }
  if (newMp.length < 8) { errEl.textContent = 'New password too short (min. 8 characters)'; return; }
  if (confirmMp !== newMp) { errEl.textContent = 'New passwords do not match'; return; }

  if (!loadVaultBlob()) { errEl.textContent = 'Vault not found'; return; }

  // Verify + re-encrypt as one locked unit so no other change lands between the read and the
  // key swap. The new key is used only for the write and rolled back if it fails, so memory
  // and the in-DOM blob never disagree about the key.
  let outcome;
  try {
    outcome = await withVaultLock(async () => {
      let entries;
      try {
        const currentKey = await CRYPTO.importKeyMaterial(currentMp, STATE.vaultUsesSecret ? secret : null);
        const payload = await CRYPTO.decryptPayload(loadVaultBlob(), currentKey);
        entries = Array.isArray(payload.entries) ? payload.entries : [];
      } catch {
        return 'wrong-credentials';
      }
      const newKey = await CRYPTO.importKeyMaterial(newMp, STATE.vaultUsesSecret ? secret : null);
      const prevKey = STATE.keyMaterial;
      STATE.keyMaterial = newKey;
      try {
        await writeFullVault(entries);
      } catch (err) {
        STATE.keyMaterial = prevKey;
        throw err;
      }
      return 'ok';
    });
  } catch {
    errEl.textContent = 'Error changing password';
    return;
  }
  if (outcome === 'wrong-credentials') {
    errEl.textContent = 'Wrong current password or secret key';
    return;
  }

  closeChangeMpModal();
  // Like wipe: a linked file gets the re-keyed vault right away (outside the lock);
  // otherwise it stays dirty for Save File.
  if (getFileHandle()) await saveVaultFile();
  toast('Master password changed. Older backups still need the old password - make a new backup.', 'success',
    { duration: 8000 });
}

// Removes all entries + folders, keeps password/key/settings. Resolves once the wipe lands
// (stays pending if the user cancels). The caller closes the settings modal on resolve, so
// this dialog doesn't reach into other dialogs.
function wipeAll() {
  return new Promise((resolve) => {
    confirmWithMasterPassword('Delete ALL data? This action is irreversible!', async () => {
      await withVaultLock(async () => {
        STATE.folders = [];
        STATE.activeFolderFilter = null;
        STATE.activeTagFilters = [];
        STATE.selectedIds = [];
        await writeFullVault([], { _folders: [] });
      });
      // Save outside the lock (saveVaultFile waits for the lock queue to drain).
      if (getFileHandle()) {
        await saveVaultFile();
      }
      setSearchQuery('');
      toast('All data deleted', 'success');
      resolve();
    });
  });
}

export {
  confirmWithMasterPassword, closeMpModal, confirmMpModal,
  changeMasterPassword, closeChangeMpModal, confirmChangeMasterPassword,
  wipeAll
};
