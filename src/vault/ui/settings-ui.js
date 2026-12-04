import { STATE } from '../state.js';
import { MIN_ITERATIONS, autoSaveAllowed } from '../../shared/crypto.js';
import { canLinkFiles, isFileLinked } from '../io/vault-io.js';

function formatDuration(sec) {
  return sec >= 3600 ? (sec / 3600) + ' hour' : Math.round(sec / 60) + ' min';
}

function showAutosaveWarning(text) {
  const el = document.getElementById('autosave-warn');
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
}

// Auto-save must be shorter than auto-logout: hide the rest, turn off one that no longer fits.
function syncAutosaveOptions({ announce = false } = {}) {
  const timeout = parseInt(document.getElementById('setting-timeout').value, 10) || 0;
  const select = document.getElementById('setting-autosave');
  for (const opt of select.options) {
    const allowed = autoSaveAllowed(parseInt(opt.value, 10) || 0, timeout);
    opt.disabled = !allowed;
    opt.hidden = !allowed;
  }
  if (autoSaveAllowed(parseInt(select.value, 10) || 0, timeout)) return;
  select.value = '0';
  if (announce) showAutosaveWarning(`⚠️ Auto-save was set to Off: it must be shorter than auto-logout (${formatDuration(timeout)}).`);
}

function syncAutosaveLinkHint() {
  const el = document.getElementById('autosave-link-hint');
  const on = (parseInt(document.getElementById('setting-autosave').value, 10) || 0) > 0;
  let text = '';
  if (on && !canLinkFiles()) text = 'This browser can only download copies, so auto-save can\'t run here. It works in Chrome and Edge.';
  else if (on && !isFileLinked()) text = 'Auto-save starts once this tab is linked to your vault file: click «Save File» once and pick that file.';
  el.textContent = text;
  el.classList.toggle('hidden', !text);
}

function onTimeoutChange() {
  syncAutosaveOptions({ announce: true });
  syncAutosaveLinkHint();
}

function onAutosaveChange() {
  showAutosaveWarning('');
  syncAutosaveLinkHint();
}

function applySettingsToUI() {
  document.getElementById('setting-timeout').value = String(STATE.settings.timeout);
  document.getElementById('setting-iterations').value = String(STATE.settings.iterations);
  document.getElementById('setting-autosave').value = String(STATE.settings.autoSave || 0);
  showAutosaveWarning('');
  syncAutosaveOptions();
  syncAutosaveLinkHint();
}

function readSettingsFromUI() {
  STATE.settings.timeout = parseInt(document.getElementById('setting-timeout').value, 10) || 0;
  // An unknown/empty select value must never become NaN iterations (encrypt would fail).
  const it = parseInt(document.getElementById('setting-iterations').value, 10);
  if (it >= MIN_ITERATIONS) STATE.settings.iterations = it;
  STATE.settings.autoSave = parseInt(document.getElementById('setting-autosave').value, 10) || 0;
}

export { applySettingsToUI, readSettingsFromUI, onTimeoutChange, onAutosaveChange };
