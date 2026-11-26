import { CRYPTO } from '../../shared/crypto.js';
import { toast, downloadBlob } from '../../shared/utils.js';
import { STATE, getFileHandle, setFileHandle, getOriginalHtml } from '../state.js';

function loadVaultBlob() {
  const el = document.getElementById('vault-encrypted-data');
  if (!el) return null;
  const text = el.textContent.trim();
  if (!text || text === 'null') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function setVaultBlob(encrypted) {
  const el = document.getElementById('vault-encrypted-data');
  el.textContent = encrypted ? '\n' + JSON.stringify(encrypted) + '\n' : 'null';
}

function buildHtmlDocument() {
  const liveVault = document.getElementById('vault-encrypted-data');
  const blobText = liveVault.textContent.trim();
  const origHtml = getOriginalHtml();
  // Use the function form so `$&`, `$1`, etc. in the blob text aren't read as replace patterns.
  const html = origHtml.replace(
    /(<script[^>]*id="vault-encrypted-data"[^>]*>)[\s\S]*?(<\/script>)/i,
    (m, a, b) => `${a}\n${blobText}\n${b}`
  );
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

function withVaultLock(fn) {
  const run = vaultQueue.then(() => fn());
  vaultQueue = run.catch(() => {}); // a failed cycle must not block the ones queued after it
  return run;
}

function updateDirtyPill() {
  const el = document.getElementById('dirty-pill');
  if (!el) return;
  el.classList.toggle('hidden', !STATE.dirty);
}

async function writeToHandle(handle, html) {
  const writable = await handle.createWritable();
  await writable.write(html);
  await writable.close();
}

function markSaved() {
  STATE.dirty = false;
  updateFileIndicator();
  updateDirtyPill();
}

// Auto-save: once a file is linked, changes land on disk `settings.autoSave` seconds after the
// last edit. Off (0) by default; toggling it also cancels any pending timer.
function scheduleAutoSave() {
  if (READONLY && !DEV) return;
  const delaySec = STATE.settings.autoSave || 0;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;
  if (!delaySec) return; // off - and any pending save is cancelled
  const fh = getFileHandle();
  if (!(fh && fh.createWritable)) return;
  autoSaveTimer = setTimeout(async () => {
    autoSaveTimer = null;
    await vaultQueue;
    if (!STATE.dirty) return;
    const h = getFileHandle();
    if (!(h && h.createWritable)) return;
    try {
      await writeToHandle(h, buildHtmlDocument());
      markSaved();
      toast('Auto-saved', 'success');
    } catch { /* stays dirty - the manual Save File path is still available */ }
  }, delaySec * 1000);
}

// The filename the user's vault is known by in this tab: the picked file's name, or the name
// suggested on create. Falls back to the page's own filename (a reopened vault).
let knownFileName = null;
const NEW_VAULT_FILENAME = 'my-vault.html';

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
  // Mutations may still be queued or in flight (e.g. settings Save just clicked); let them
  // land first, otherwise we'd serialize a stale blob into the file.
  await vaultQueue;
  try {
    const html = buildHtmlDocument();
    const handle = getFileHandle();

    if (handle && handle.createWritable) {
      try {
        await writeToHandle(handle, html);
        setFileHandle(handle);
        markSaved();
        toast('File saved', 'success');
        return 'saved';
      } catch (err) {
        if (err.name === 'AbortError') return 'aborted';
        setFileHandle(null);
        updateFileIndicator();
      }
    }
    if (window.showSaveFilePicker) {
      try {
        const suggestedName = opts.firstSave ? NEW_VAULT_FILENAME : getSuggestedName();
        const picked = await window.showSaveFilePicker({
          suggestedName,
          types: [{ description: 'HTML', accept: { 'text/html': ['.html'] } }]
        });
        await writeToHandle(picked, html);
        setFileHandle(picked);
        if (picked.name) knownFileName = picked.name;
        markSaved();
        toast('File saved', 'success');
        return 'saved';
      } catch (err) {
        if (err.name === 'AbortError') return 'aborted';
      }
    }
    if (opts.firstSave) knownFileName = NEW_VAULT_FILENAME;
    const name = getSuggestedName();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    downloadBlob(name, blob,
      opts.firstSave ? `Downloaded ${name}` : `Downloaded ${name} - replace your previous copy`, 'info');
    markSaved();
    return 'downloaded';
  } catch {
    toast('Error saving file', 'error');
    return 'error';
  }
}

function getSuggestedName() {
  if (knownFileName) return knownFileName;
  try {
    const url = new URL(location.href);
    const pathname = url.pathname;
    const name = pathname.substring(pathname.lastIndexOf('/') + 1);
    return name && name.length > 1 ? name : 'vault.html';
  } catch { return 'vault.html'; }
}

function formatAutoSave(sec) {
  return sec >= 3600 ? `${sec / 3600} h` : sec >= 60 ? `${Math.round(sec / 60)} min` : `${sec} s`;
}

function updateFileIndicator() {
  const el = document.getElementById('file-indicator');
  if (!el) return;
  const fh = getFileHandle();
  if (READONLY) {
    el.textContent = '👁 view (read-only)';
    el.title = 'View mode: viewing works, but saving changes is disabled';
    el.style.color = 'var(--warning)';
  } else if (fh && fh.createWritable) {
    el.textContent = '🔗 ' + (fh.name || 'file linked');
    el.title = STATE.settings.autoSave
      ? `Linked: changes auto-save to this file every ${formatAutoSave(STATE.settings.autoSave)} (and on «Save File» click)`
      : 'Linked: changes are written to this file when you click «Save File» (auto-save is off - see Settings)';
    el.style.color = 'var(--success)';
  } else {
    el.textContent = 'file not linked';
    el.title = 'No file link: use «Save File» to write data to disk';
    el.style.color = 'var(--warning)';
  }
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
  loadVaultBlob, setVaultBlob, saveVaultFile,
  updateFileIndicator, updateDirtyPill, toEntryRecord, readFullVault, writeFullVault, rewriteVault, withVaultLock, getEntryById,
  primeSessionKey, clearSessionKey,
  getSuggestedName
};
