import { STATE, setOriginalHtml } from './state.js';
import { bindDelegatedEvents } from './dom-events.js';
import { updateLoginUI, handleCreateVault, handleLogout } from './auth/auth.js';
import { touchSession } from './auth/session.js';
import { closeEntryView, closeFieldPicker, closeDiscardModal, wireEntryViewOutsideClose } from './actions/entries.js';
import { isFieldPickerOpen } from './ui/field-picker.js';
import { closeMpModal, closeChangeMpModal } from './dialogs/mp-confirm.js';
import { closeFirstSaveModal } from './dialogs/secret-setup.js';
import { closeSettings } from './dialogs/settings.js';
import { loadVaultBlob, toEntryRecord, primeSessionKey } from './io/vault-io.js';
import { toast } from '../shared/utils.js';
import { normalizeSettings } from '../shared/crypto.js';
import { enforceSingleFolder } from './core/folder-membership.js';
import { openVault } from '../shared/vault-open.js';
import { showApp } from './ui/app-ui.js';
import { closeImportModal } from './io/import-export.js';
import { wireHelpTooltips, wireHelpPopovers } from './ui/help-tooltip.js';
import { closeFolderDeleteModal } from './ui/folders.js';

function wireKeyboard() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') handleEscape();
    else if (e.key === 'Tab') trapFocus(e);
  });
}

// Focus trap: while a dialog is open, Tab / Shift+Tab cycle inside the top-most dialog
// (highest z-index; ties go to the later one in the DOM) instead of the page behind it.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function topMostDialog() {
  const open = [...document.querySelectorAll('.modal-overlay.active')];
  if (!open.length) return null;
  return open.reduce((top, el) =>
    (Number(getComputedStyle(el).zIndex) || 0) >= (Number(getComputedStyle(top).zIndex) || 0) ? el : top);
}

function tabOrder(container) {
  const els = [...container.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null && el.tabIndex >= 0);
  // Browser order: positive tabindex values first (ascending), then tabindex 0 in DOM order.
  const pos = els.filter(el => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
  return [...pos, ...els.filter(el => el.tabIndex === 0)];
}

function trapFocus(e) {
  const dialog = topMostDialog();
  if (!dialog) return;
  const order = tabOrder(dialog);
  if (!order.length) { e.preventDefault(); return; }
  const first = order[0];
  const last = order[order.length - 1];
  const inside = dialog.contains(document.activeElement);
  if (!inside) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
  if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
}

function markDialogs() {
  document.querySelectorAll('.modal-overlay > .modal').forEach(m => {
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
  });
}

// Esc closes only the top-most layer, so closing the field picker doesn't close the entry modal.
// The entry modal ignores Esc: a draft closes only via Cancel / ✕, so a stray Esc can't lose typed data.
function handleEscape() {
  const isOpen = id => document.getElementById(id)?.classList.contains('active');
  if (isOpen('discard-modal')) { closeDiscardModal(); return; }        // = "Keep editing"
  if (isFieldPickerOpen()) { closeFieldPicker(); return; }
  if (isOpen('mp-modal')) { closeMpModal(); return; }
  if (isOpen('change-mp-modal')) { closeChangeMpModal(); return; }
  if (isOpen('first-save-modal')) { closeFirstSaveModal(); return; }
  if (FEATURE_IMPORTEXPORT && isOpen('import-modal')) { closeImportModal(); return; }
  if (FEATURE_FOLDERS && isOpen('folder-delete-modal')) { closeFolderDeleteModal(); return; }
  if (isOpen('entry-modal')) return;
  if (isOpen('settings-modal')) { closeSettings(); return; }
  if (isOpen('view-modal')) { closeEntryView(); return; }
}

// The confirm field must be typed, not pasted, so the user really re-enters the password.
function wireConfirmPassword() {
  const input = document.getElementById('confirm-password');
  if (!input) return;
  input.addEventListener('paste', (e) => {
    e.preventDefault();
    toast('Paste is disabled here - type the password to confirm', 'info');
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !loadVaultBlob()) handleCreateVault();
  });
}

function wireBeforeUnload() {
  window.addEventListener('beforeunload', e => {
    if (STATE.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

function wireSessionTouch() {
  const events = ['keydown', 'mousedown', 'mousemove', 'touchstart', 'scroll'];
  for (const evt of events) {
    document.addEventListener(evt, touchSession, { passive: true });
  }
}

async function autoUnlockDemo() {
  try {
    const blob = loadVaultBlob();
    if (!blob) return false;
    const { keyMaterial, payload, usesSecret, sessionKey } = await openVault(blob, {
      password: DEMO_CREDENTIALS.password, secret: DEMO_CREDENTIALS.secret,
    });
    STATE.keyMaterial = keyMaterial;
    primeSessionKey(keyMaterial, sessionKey);
    STATE.vaultUsesSecret = usesSecret;
    STATE.settings = normalizeSettings(payload.settings);
    STATE.entries = (Array.isArray(payload.entries) ? payload.entries : []).map(toEntryRecord);
    STATE.folders = enforceSingleFolder(Array.isArray(payload._folders) ? payload._folders : []);
    showApp();
    return true;
  } catch (err) {
    console.error('demo auto-unlock failed:', err);
    return false;
  }
}

(async function init() {
  if (HOSTED) {
    // A vault saved from the online page is the user's own file: leave the online-only notice out of it.
    const root = document.documentElement.cloneNode(true);
    root.querySelectorAll('.hosted-only').forEach(el => el.remove());
    setOriginalHtml(root.outerHTML);
  } else {
    setOriginalHtml(document.documentElement.outerHTML);
  }

  let demoMode = AUTO_UNLOCK && DEMO_CREDENTIALS ?
      await autoUnlockDemo() : false;

  if (!demoMode) {
    // Force the login screen visible, in case a saved DOM left inline styles behind.
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app-screen').style.display = 'none';

    if (!window.crypto || !crypto.subtle) {
      document.getElementById('login-form').innerHTML = `
        <p class="crypto-error">
          <b>Cryptography unavailable</b> in this environment.<br><br>
          Open this file in a newer browser (Safari, Firefox, Chrome/Edge).
        </p>`;
      return;
    }
    updateLoginUI();
  }

  const tc = document.getElementById('toast-container');
  if (tc) tc.innerHTML = '';

  const vb = document.getElementById('view-body');
  if (vb) vb.innerHTML = '';

  bindDelegatedEvents();
  // session.js fires this on timeout. An event avoids an import cycle with auth.js.
  window.addEventListener('vault-session-expired', handleLogout);
  wireEntryViewOutsideClose();
  wireHelpTooltips();
  if (HOSTED) wireHelpPopovers();
  wireKeyboard();
  markDialogs();
  wireConfirmPassword();
  wireBeforeUnload();
  if (FEATURE_SESSIONMANAGER) wireSessionTouch();
})();
