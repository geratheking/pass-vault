import { CRYPTO, normalizeSettings } from '../../shared/crypto.js';
import { vaultRequiresSecret } from '../../shared/secrets.js';
import { toast, downloadBlob } from '../../shared/utils.js';
import { STATE, getFileHandle, setFileHandle, getOriginalHtml } from '../state.js';
import { enforceSingleFolder } from '../core/folder-membership.js';
import { askChoice } from '../dialogs/confirm.js';

const BLOB_SCRIPT_RE = /(<script[^>]*id="vault-encrypted-data"[^>]*>)([\s\S]*?)(<\/script>)/i;

// 'damaged' must never count as 'empty', or the app offers to create a new vault over it.
function parseVaultBlob(text) {
  const t = (text || '').trim();
  if (!t || t === 'null') return { state: 'empty', blob: null };
  try {
    const blob = JSON.parse(t);
    if (blob && typeof blob.salt === 'string' && typeof blob.iv === 'string' && typeof blob.data === 'string') {
      return { state: 'ok', blob };
    }
  } catch { /* damaged */ }
  return { state: 'damaged', blob: null };
}

function readVaultBlob() {
  const el = document.getElementById('vault-encrypted-data');
  return el ? parseVaultBlob(el.textContent) : { state: 'damaged', blob: null };
}

function loadVaultBlob() {
  return readVaultBlob().blob;
}

function isVaultDamaged() {
  return readVaultBlob().state === 'damaged';
}

function setVaultBlob(encrypted) {
  const el = document.getElementById('vault-encrypted-data');
  el.textContent = encrypted ? '\n' + JSON.stringify(encrypted) + '\n' : 'null';
}

function currentBlobText() {
  return document.getElementById('vault-encrypted-data').textContent.trim();
}

function blobTextOf(html) {
  const m = BLOB_SCRIPT_RE.exec(html || '');
  return m ? m[2].trim() : null;
}

function buildHtmlDocument() {
  const blobText = currentBlobText();
  // Use the function form so `$&`, `$1`, etc. in the blob text aren't read as replace patterns.
  const html = getOriginalHtml().replace(BLOB_SCRIPT_RE, (m, open, old, close) => `${open}\n${blobText}\n${close}`);
  // documentElement.outerHTML never includes the doctype; without it every saved vault would
  // open in quirks mode (different layout rules than the template).
  return '<!DOCTYPE html>\n' + html;
}

let autoSaveTimer = null;

// Vault mutation lock: every read-modify-write of the blob runs its whole cycle inside
// withVaultLock() so cycles line up. Otherwise a slow cycle that read an older blob would write
// last and silently drop the other change. saveVaultFile / auto-save wait for
// the queue to drain. Never call saveVaultFile() or withVaultLock from inside a locked callback.
let vaultQueue = Promise.resolve();

// File lock: manual saves and auto-saves write one at a time, so an older snapshot can't land last.
let fileQueue = Promise.resolve();

// Bumped on every vault write. A save clears "unsaved" only if it didn't change meanwhile.
let revision = 0;

// Pending vault cycles + file writes. Above 0: closing the tab asks, locking waits.
let busy = 0;

function withVaultLock(fn) {
  busy++;
  const run = vaultQueue.then(() => fn()).finally(() => { busy--; });
  vaultQueue = run.catch(() => {}); // a failed cycle must not block the ones queued after it
  return run;
}

function withFileLock(fn) {
  const run = fileQueue.then(() => fn());
  fileQueue = run.catch(() => {});
  return run;
}

function isVaultBusy() {
  return busy > 0;
}

// Resolves when queued cycles finish, or after maxMs.
function whenVaultIdle(maxMs = 5000) {
  return Promise.race([vaultQueue, new Promise(resolve => setTimeout(resolve, maxMs))]);
}

// Download saves can fail unseen, so closing the tab asks until the user confirms the download.
let downloadUnconfirmed = false;
// Why the last auto-save failed; shown until a save succeeds.
let autoSaveError = null;
const CHANGED_ON_DISK = 'changed on disk';

// Last successful write, shown in the status bar.
let lastSaved = null; // { auto, at }

function updateDirtyPill() {
  const el = document.getElementById('dirty-pill');
  if (el) el.classList.toggle('hidden', !STATE.dirty);
  const note = document.getElementById('saved-note');
  if (note) {
    const show = !STATE.dirty && !!lastSaved;
    note.classList.toggle('hidden', !show);
    if (show) {
      const time = lastSaved.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      note.textContent = `✓ ${lastSaved.auto ? 'auto-saved' : 'saved'} at ${time}`;
    }
  }
  const dl = document.getElementById('download-confirm-btn');
  if (dl) dl.classList.toggle('hidden', STATE.dirty || !downloadUnconfirmed);
}

async function writeToHandle(handle, html) {
  const writable = await handle.createWritable();
  try {
    await writable.write(html);
    await writable.close();
  } catch (err) {
    // Drop the half-written temp file; the file on disk is still the previous version.
    try { await writable.abort(); } catch { /* already closed or errored */ }
    throw err;
  }
}

// What this tab last saw on disk. A different lastModified + blob = changed elsewhere.
let syncedBlob = null;
let diskStamp = null; // { handle, lastModified }

function knownBlob() {
  return syncedBlob ?? blobTextOf(getOriginalHtml());
}

function markSynced(handle, file, blobText) {
  syncedBlob = blobText;
  diskStamp = { handle, lastModified: file.lastModified };
}

async function changedOnDisk(handle) {
  let file;
  try { file = await handle.getFile(); } catch { return false; } // missing / unreadable: the write reports it
  if (diskStamp && diskStamp.handle === handle && file.lastModified === diskStamp.lastModified) return false;
  const onDisk = blobTextOf(await file.text());
  // A new or non-vault file has nothing to lose; the same vault just touched isn't a conflict.
  if (onDisk === null || parseVaultBlob(onDisk).state === 'empty') return false;
  return onDisk !== knownBlob();
}

function namedError(name) {
  const err = new Error(name);
  err.name = name;
  return err;
}

// A save counts only once the file read back holds exactly what was written.
async function writeVerified(handle, html) {
  busy++;
  try {
    await writeToHandle(handle, html);
    const file = await handle.getFile();
    const intact = await file.text() === html;
    markSynced(handle, file, blobTextOf(html)); // even a bad write is ours, not a change made elsewhere
    if (!intact) throw namedError('VerifyError');
  } finally {
    busy--;
  }
}

function saveErrorText(err) {
  if (err && err.name === 'VerifyError') return 'the file read back after saving does not match';
  return (err && err.name) || 'error';
}

function markSaved({ downloaded = false, written = true, auto = false } = {}) {
  STATE.dirty = false;
  lastSaved = written && !downloaded ? { auto, at: new Date() } : null;
  downloadUnconfirmed = downloaded;
  autoSaveError = null;
  updateFileIndicator();
  updateDirtyPill();
}

// rev = revision of the written snapshot. Changed since then: stays "unsaved".
function finishSave(rev, opts) {
  if (rev === revision) { markSaved(opts); return; }
  autoSaveError = null;
  updateFileIndicator();
}

function isDownloadUnconfirmed() {
  return downloadUnconfirmed;
}

function confirmDownload() {
  downloadUnconfirmed = false;
  updateDirtyPill();
  toast('Marked as saved', 'success');
}

let lastActivity = Date.now();

function noteActivity() {
  lastActivity = Date.now();
}

// Saves a linked file after `settings.autoSave` seconds of no user activity. 0 = off.
function scheduleAutoSave() {
  if (READONLY && !DEV) return;
  const idleMs = (STATE.settings.autoSave || 0) * 1000;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;
  if (!idleMs) return; // off - and any pending save is cancelled
  const fh = getFileHandle();
  if (!(fh && fh.createWritable)) return;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    if (Date.now() - lastActivity < idleMs) scheduleAutoSave(); // active meanwhile: wait again
    else withFileLock(autoSaveNow);
  }, Math.max(0, lastActivity + idleMs - Date.now()));
}

async function autoSaveNow() {
  await vaultQueue;
  const h = getFileHandle();
  if (!STATE.dirty || !(h && h.createWritable)) return;
  const rev = revision;
  const html = buildHtmlDocument();
  try {
    if (await changedOnDisk(h)) {
      // Never overwrite someone else's changes unattended; Save File asks what to do.
      autoSaveError = CHANGED_ON_DISK;
      updateFileIndicator();
      toast('Auto-save paused: the vault file was changed outside this tab. Click «Save File» to choose what to do.',
        'error', { duration: 10000 });
      return;
    }
    await writeVerified(h, html);
    finishSave(rev, { auto: true });
    toast('Auto-saved', 'success');
  } catch (err) {
    autoSaveError = saveErrorText(err);
    updateFileIndicator();
    toast(`Auto-save failed (${autoSaveError}): your latest changes are NOT in the file. Click «Save File».`,
      'error', { duration: 10000 });
  }
}

// The filename the user's vault is known by in this tab: the picked file's name, or the name
// suggested on create. Falls back to the page's own filename (a reopened vault).
let knownFileName = null;
const NEW_VAULT_FILENAME = 'my-vault.html';

function linkFile(handle) {
  setFileHandle(handle);
  if (handle.name) knownFileName = handle.name;
}

// opts.firstSave: the first save of a freshly created vault (from the master template).
async function saveVaultFile(opts = {}) {
  if (READONLY && !DEV) {
    toast('View mode: saving is only available on desktop', 'info');
    return 'error';
  }
  if (!STATE.keyMaterial && !DEV) {
    toast('Login to vault first', 'error');
    return 'error';
  }
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;
  return withFileLock(() => saveNow(opts));
}

async function saveNow(opts) {
  // Let queued mutations land first, or a stale blob gets saved.
  await vaultQueue;
  try {
    const rev = revision;
    const html = buildHtmlDocument();
    const handle = getFileHandle();

    if (handle && handle.createWritable) {
      try {
        if (await changedOnDisk(handle)) return await resolveConflict(handle, html, rev);
        await writeVerified(handle, html);
        finishSave(rev);
        toast('File saved', 'success');
        return 'saved';
      } catch (err) {
        if (err.name === 'AbortError') return 'aborted';
        toast(`Could not write to ${handle.name || 'the linked file'} (${saveErrorText(err)}) - choose where to save`,
          'error', { duration: 8000 });
        setFileHandle(null);
        autoSaveError = null;
        updateFileIndicator();
      }
    }
    if (window.showSaveFilePicker) {
      const status = await pickAndWrite(html, rev, opts.firstSave ? NEW_VAULT_FILENAME : getSuggestedName());
      if (status) return status;
    }
    if (opts.firstSave) knownFileName = NEW_VAULT_FILENAME;
    const name = getSuggestedName();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    downloadBlob(name, blob,
      opts.firstSave ? `Downloaded ${name}` : `Downloaded ${name} - replace your previous copy`, 'info');
    // A new vault has no entries yet: no confirmation needed.
    finishSave(rev, { downloaded: !opts.firstSave });
    return 'downloaded';
  } catch {
    toast('Error saving file', 'error');
    return 'error';
  }
}

// Save-As picker. Returns null when the download fallback should take over.
async function pickAndWrite(html, rev, suggestedName) {
  let picked;
  try {
    picked = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: 'HTML', accept: { 'text/html': ['.html'] } }]
    });
  } catch (err) {
    return err.name === 'AbortError' ? 'aborted' : null;
  }
  try {
    if (await changedOnDisk(picked)) return await resolveConflict(picked, html, rev);
    await writeVerified(picked, html);
  } catch (err) {
    if (err.name === 'AbortError') return 'aborted';
    toast(`Could not write to ${picked.name || 'the chosen file'} (${saveErrorText(err)})`, 'error', { duration: 8000 });
    return null;
  }
  linkFile(picked);
  finishSave(rev);
  toast(`Saved and linked to ${picked.name || 'this file'}: next saves go straight into it`, 'success', { duration: 6000 });
  return 'saved';
}

async function resolveConflict(handle, html, rev) {
  const choice = await askChoice(
    `«${handle.name || 'The vault file'}» has changes that are not in this tab (made in another tab, ` +
    'browser, computer or by a sync app). Reload replaces this tab\'s unsaved changes with the newer file. ' +
    'Save as copy keeps both. Overwrite replaces the newer file with this tab\'s data.',
    {
      title: 'The vault file has changed',
      choices: [
        { label: 'Cancel', value: false },
        { label: 'Reload newer file', value: 'reload' },
        { label: 'Save as copy', value: 'copy' },
        { label: 'Overwrite', value: 'overwrite', danger: true },
      ],
    });
  if (choice === 'reload') return reloadFromFile(handle);
  if (choice === 'copy') return (await pickAndWrite(html, rev, copyName(handle.name))) || 'error';
  if (choice !== 'overwrite') return 'aborted';
  await writeVerified(handle, html);
  linkFile(handle);
  finishSave(rev);
  toast('File saved', 'success');
  return 'saved';
}

function copyName(name) {
  return `${(name || getSuggestedName()).replace(/\.html?$/i, '')} (copy).html`;
}

// Loads a decrypted vault into memory (login, demo auto-unlock, reload of a newer file).
function applyVaultPayload({ keyMaterial, payload, usesSecret, sessionKey }) {
  STATE.keyMaterial = keyMaterial;
  primeSessionKey(keyMaterial, sessionKey); // reuse the derivation for every later save
  STATE.vaultUsesSecret = usesSecret;
  STATE.settings = normalizeSettings(payload.settings);
  STATE.entries = (Array.isArray(payload.entries) ? payload.entries : []).map(toEntryRecord);
  // Older vaults may put an entry in several folders; fix in memory, persist on the next write.
  STATE.folders = enforceSingleFolder(Array.isArray(payload._folders) ? payload._folders : []);
}

// Loads the newer file from disk. Different credentials: locks so the user logs in again.
async function reloadFromFile(handle) {
  let file, parsed;
  try {
    file = await handle.getFile();
    parsed = parseVaultBlob(blobTextOf(await file.text()));
  } catch { /* reported below */ }
  if (!parsed || parsed.state !== 'ok') {
    toast('The file on disk can\'t be read as a vault - nothing was changed', 'error', { duration: 8000 });
    return 'error';
  }
  const opened = await withVaultLock(async () => {
    setVaultBlob(parsed.blob);
    revision++;
    linkFile(handle);
    markSynced(handle, file, currentBlobText());
    markSaved({ written: false });
    try {
      const { payload, sessionKey } = await CRYPTO.openPayload(parsed.blob, STATE.keyMaterial);
      applyVaultPayload({ keyMaterial: STATE.keyMaterial, payload, usesSecret: vaultRequiresSecret(parsed.blob), sessionKey });
      return true;
    } catch {
      return false;
    }
  });
  if (opened) {
    window.dispatchEvent(new CustomEvent('vault-reloaded'));
    toast('Loaded the newer file', 'success');
  } else {
    toast('The newer file uses a different password or secret key - log in again', 'info', { duration: 8000 });
    window.dispatchEvent(new CustomEvent('vault-session-expired'));
  }
  return 'reloaded';
}

function getSuggestedName() {
  if (knownFileName) return knownFileName;
  try {
    const url = new URL(location.href);
    const pathname = url.pathname;
    let name = pathname.substring(pathname.lastIndexOf('/') + 1);
    // "My%20Vault.html" -> "My Vault.html", or the save creates a second file.
    try { name = decodeURIComponent(name); } catch { /* malformed escape: keep the name as is */ }
    return name && name.length > 1 ? name : 'vault.html';
  } catch { return 'vault.html'; }
}

function formatAutoSave(sec) {
  return sec >= 3600 ? `${sec / 3600} h` : sec >= 60 ? `${Math.round(sec / 60)} min` : `${sec} s`;
}

function canLinkFiles() {
  return !!window.showSaveFilePicker;
}

function isFileLinked() {
  const fh = getFileHandle();
  return !!(fh && fh.createWritable);
}

// [text, color, plain-words help] for the status bar.
function fileIndicatorState() {
  const fh = getFileHandle();
  const name = (fh && fh.name) || 'your vault file';
  if (READONLY) {
    return ['👁 view (read-only)', 'var(--warning)', 'View mode: you can read the vault here, but not save changes.'];
  }
  if (isFileLinked() && autoSaveError === CHANGED_ON_DISK) {
    return ['⚠ file changed on disk', 'var(--danger)',
      `${name} was changed outside this tab (another tab, browser, computer or a sync app), so auto-save stopped.\n` +
      'Click «Save File» to choose: reload the newer file, save a copy, or overwrite it.'];
  }
  if (isFileLinked() && autoSaveError) {
    return ['⚠ auto-save failed', 'var(--danger)',
      `Could not save into ${name} (${autoSaveError}).\nYour latest changes are not in the file - click «Save File».`];
  }
  if (isFileLinked()) {
    const auto = STATE.settings.autoSave
      ? `Auto-save also does it after ${formatAutoSave(STATE.settings.autoSave)} without activity.`
      : 'Auto-save is off (Settings).';
    return ['🔗 ' + name, 'var(--success)',
      `This tab is linked to ${name}: «Save File» writes straight into it, no dialog.\n${auto}`];
  }
  if (!canLinkFiles()) {
    return ['saves as download', 'var(--warning)',
      "This browser can't write into files.\n" +
      '«Save File» downloads a new copy of your vault each time.\n' +
      'Chrome can save straight into the file (and auto-save).'];
  }
  return ['file not linked', 'var(--warning)',
    'Linking tells the browser which file is your vault, so the app can save into it directly.\n' +
    'Click «Save File», pick your vault file and confirm «Replace».\n' +
    'After that every save goes straight into it, with no dialog, also enables auto-save.\n' +
    'The browser forgets the link when the tab closes, so you link once per visit.'];
}

function updateFileIndicator() {
  const el = document.getElementById('file-indicator');
  if (!el) return;
  const [text, color, help] = fileIndicatorState();
  el.textContent = text;
  el.title = help;
  el.style.color = color;
  const helpEl = document.getElementById('file-indicator-help');
  if (helpEl) helpEl.setAttribute('data-tooltip', help);
}

function toEntryRecord(entry) {
  return {
    id: entry.id,
    name: entry.name || '',
    fields: entry.fields || [],
    tags: [...(entry.tags || [])],
    createdAt: entry.createdAt || null,
    updatedAt: entry.updatedAt || null
  };
}

// Session key: one PBKDF2 derivation per session instead of two per save. The AES key derived
// at login (or the first write) is kept in memory with its salt; every write reuses it with a
// fresh random IV. Re-derived with a new salt when the key material or iteration count changes,
// and dropped on logout.
let sessionKey = null; // { keyMaterial, aesKey, salt, iterations }

function primeSessionKey(keyMaterial, key) {
  sessionKey = key ? { keyMaterial, ...key } : null;
}

function clearSessionKey() {
  sessionKey = null;
}

async function currentSessionKey() {
  const iterations = STATE.settings.iterations;
  if (!sessionKey || sessionKey.keyMaterial !== STATE.keyMaterial || sessionKey.iterations !== iterations) {
    const fresh = await CRYPTO.newSessionKey(STATE.keyMaterial, iterations);
    sessionKey = { keyMaterial: STATE.keyMaterial, ...fresh };
  }
  return sessionKey;
}

// The decrypted vault already lives in memory (STATE.entries / STATE.folders / STATE.settings,
// loaded at login and refreshed by every write under the vault lock), so a read-modify-write
// starts from a copy of it - no decrypt, no PBKDF2. Entries are deep-cloned so a caller's
// mutation can't leak into STATE before the write succeeds.
async function readFullVault() {
  if (!loadVaultBlob() || !STATE.keyMaterial) throw new Error('locked');
  return {
    entries: STATE.entries.map(e => structuredClone(e)),
    settings: { ...STATE.settings },
    _folders: STATE.folders.map(f => ({ ...f, entryIds: [...(f.entryIds || [])] }))
  };
}

// Encrypt + replace the in-DOM blob. A read-modify-write caller must run inside
// withVaultLock() (see above); plain writes with no prior read (vault creation) may call it directly.
async function writeFullVault(entries, vaultData = null) {
  const folders = vaultData && vaultData._folders ? vaultData._folders : STATE.folders;
  const key = await currentSessionKey();
  const encrypted = await CRYPTO.encryptWithSessionKey(
    { entries, settings: STATE.settings, _folders: folders },
    key,
    STATE.vaultUsesSecret
  );
  setVaultBlob(encrypted);
  revision++;
  STATE.entries = entries.map(toEntryRecord);
  STATE.dirty = true;
  updateDirtyPill();
  scheduleAutoSave();
}

// Read the current vault and write it back as ONE locked unit. `mutate(vault)` returns
// { entries, vaultData }. Used by settings-save.
function rewriteVault(mutate) {
  return withVaultLock(async () => {
    const vault = await readFullVault();
    const { entries, vaultData } = mutate(vault);
    await writeFullVault(entries, vaultData);
  });
}

// The entry already lives in STATE.entries (populated at login and refreshed by every
// write) - look it up there instead of re-decrypting the whole vault for one read.
function getEntryById(id) {
  return STATE.entries.find(e => e.id === id) || null;
}

export {
  loadVaultBlob, isVaultDamaged, setVaultBlob, saveVaultFile, applyVaultPayload,
  updateFileIndicator, updateDirtyPill, toEntryRecord, readFullVault, writeFullVault, rewriteVault, withVaultLock, getEntryById,
  primeSessionKey, clearSessionKey, noteActivity, canLinkFiles, isFileLinked,
  getSuggestedName, isVaultBusy, whenVaultIdle, isDownloadUnconfirmed, confirmDownload
};
