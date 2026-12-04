import { toast } from '../../shared/utils.js';
import { STATE, setSettingsSnapshot, getSettingsSnapshot } from '../state.js';
import { rewriteVault, updateFileIndicator } from '../io/vault-io.js';
import { applySettingsToUI, readSettingsFromUI } from '../ui/settings-ui.js';
import { startSessionTimer } from '../auth/session.js';

/* Settings modal: Save applies + persists; Close/✕/Esc cancel and restore the last saved values */

function openSettings() {
  applySettingsToUI();
  setSettingsSnapshot({
    timeout: STATE.settings.timeout,
    iterations: STATE.settings.iterations,
    autoSave: STATE.settings.autoSave || 0
  });
  document.getElementById('settings-modal').classList.add('active');
}

async function saveSettings() {
  const modal = document.getElementById('settings-modal');
  if (!modal.classList.contains('active')) return;
  readSettingsFromUI();
  const snapshot = getSettingsSnapshot();
  const changed = !snapshot ||
    snapshot.timeout !== STATE.settings.timeout ||
    snapshot.iterations !== STATE.settings.iterations ||
    snapshot.autoSave !== (STATE.settings.autoSave || 0);
  setSettingsSnapshot(null);
  modal.classList.remove('active');
  if ((STATE.keyMaterial || DEV) && changed) {
    try {
      // Re-encrypt the current entries with the new settings as one serialized unit, so a
      // concurrent Save-File can't snapshot the pre-change blob.
      await rewriteVault(vault => ({ entries: vault.entries, vaultData: null }));
      if (!DEV && STATE.keyMaterial) startSessionTimer(); // not if the vault locked meanwhile
      updateFileIndicator(); // its tooltip states whether auto-save is on
      toast('Settings updated', 'success');
    } catch {
      toast('Error saving settings', 'error');
    }
  }
}

function closeSettings() {
  const modal = document.getElementById('settings-modal');
  const wasOpen = modal.classList.contains('active');
  modal.classList.remove('active');
  if (!wasOpen) return;
  setSettingsSnapshot(null);
  applySettingsToUI(); // cancel: restore the last saved values
}

export { openSettings, saveSettings, closeSettings };
