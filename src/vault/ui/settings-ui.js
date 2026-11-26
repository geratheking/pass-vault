import { STATE } from '../state.js';
import { MIN_ITERATIONS } from '../../shared/crypto.js';

function formatDuration(sec) {
  return sec >= 3600 ? (sec / 3600) + ' hour' : Math.round(sec / 60) + ' min';
}

// While the modal is open the selects are live; STATE only updates on Save.
function updateAutosaveWarning() {
  const el = document.getElementById('autosave-warn');
  if (!el) return;
  const tEl = document.getElementById('setting-timeout');
  const aEl = document.getElementById('setting-autosave');
  const timeout = tEl ? (parseInt(tEl.value, 10) || 0) : (STATE.settings.timeout || 0);
  const autoSave = aEl ? (parseInt(aEl.value, 10) || 0) : (STATE.settings.autoSave || 0);
  const conflict = autoSave > 0 && timeout > 0 && timeout < autoSave;
  el.classList.toggle('hidden', !conflict);
  if (conflict) {
    el.textContent = `⚠️ Auto-logout (${formatDuration(timeout)}) is shorter than the auto-save interval (${formatDuration(autoSave)}): ` +
      `the vault will lock before auto-save can run, so unsaved changes may be lost.`;
  }
}

function applySettingsToUI() {
  document.getElementById('setting-timeout').value = String(STATE.settings.timeout);
  document.getElementById('setting-iterations').value = String(STATE.settings.iterations);
  document.getElementById('setting-autosave').value = String(STATE.settings.autoSave || 0);
  updateAutosaveWarning();
}

function readSettingsFromUI() {
  STATE.settings.timeout = parseInt(document.getElementById('setting-timeout').value, 10) || 0;
  // An unknown/empty select value must never become NaN iterations (encrypt would fail).
  const it = parseInt(document.getElementById('setting-iterations').value, 10);
  if (it >= MIN_ITERATIONS) STATE.settings.iterations = it;
  STATE.settings.autoSave = parseInt(document.getElementById('setting-autosave').value, 10) || 0;
  updateAutosaveWarning();
}

export { applySettingsToUI, readSettingsFromUI, updateAutosaveWarning };
