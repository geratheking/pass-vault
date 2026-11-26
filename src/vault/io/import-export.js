import { CRYPTO } from '../../shared/crypto.js';
import { toast, downloadBlob } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { loadVaultBlob, readFullVault, writeFullVault, withVaultLock } from './vault-io.js';
import { renderHome } from '../actions/filter-sync.js';
import { confirmWithMasterPassword } from '../dialogs/mp-confirm.js';
import { enforceSingleFolder } from '../core/folder-membership.js';
import { addImportAsNew, looksLikeVaultBackup } from '../core/import-merge.js';
import { plural } from '../../shared/utils.js';

async function exportData() {
  if (READONLY && !DEV) { toast('View mode: export not available', 'info'); return; }
  if (!STATE.keyMaterial && !DEV) { toast('Login to vault first', 'error'); return; }
  try {
    const blob = loadVaultBlob();
    const out = new Blob([JSON.stringify(blob, null, 2)], { type: 'application/json' });
    downloadBlob(`vault-export-${new Date().toISOString().slice(0, 10)}.json`, out, 'Export complete');
  } catch {
    toast('Export error', 'error');
  }
}

async function importData(event) {
  if (READONLY && !DEV) { toast('View mode: import not available', 'info'); return; }
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;

  let imported;
  try {
    imported = JSON.parse(await file.text());
  } catch {
    toast('Invalid file format', 'error');
    return;
  }

  // DEV: accept plain JSON with an entries array; otherwise use the encrypted path.
  if (DEV && Array.isArray(imported.entries)) {
    const importedEntries = imported.entries;
    const importedFolders = Array.isArray(imported._folders) ? imported._folders : [];
    if (importedEntries.length === 0) {
      toast('No entries in file', 'info');
      return;
    }
    STATE.pendingImportFolders = importedFolders.length > 0 ? importedFolders : null;
    if (STATE.entries.length > 0) {
      openImportModal(importedEntries, importedFolders);
    } else {
      await applyImport(importedEntries, true); // empty vault: same "add all" path
    }
    return;
  }

  if (!STATE.keyMaterial) {
    toast('Login to vault first', 'error');
    return;
  }

  if (!looksLikeVaultBackup(imported)) {
    toast("This file isn't a vault backup (use a file made with «Export JSON»)", 'error');
    return;
  }

  let decrypted;
  try {
    decrypted = await CRYPTO.decryptPayload(imported, STATE.keyMaterial);
  } catch {
    toast('Cannot decrypt this backup - it was made with a different master password or secret key', 'error');
    return;
  }

  const importedEntries = Array.isArray(decrypted.entries) ? decrypted.entries : [];
  const importedFolders = Array.isArray(decrypted._folders) ? decrypted._folders : [];
  if (importedEntries.length === 0) {
    toast('No entries in file', 'info');
    return;
  }

  STATE.pendingImportFolders = importedFolders.length > 0 ? importedFolders : null;
  if (STATE.entries.length > 0) {
    openImportModal(importedEntries, importedFolders);
  } else {
    await applyImport(importedEntries, true); // empty vault: same "add all" path
  }
}

function openImportModal(entries, folders) {
  STATE.pendingImportEntries = entries;
  const nf = folders ? folders.length : 0;
  const folderMsg = nf > 0 ? ` and ${plural(nf, 'folder')}` : '';
  document.getElementById('import-message').textContent =
    `The file has ${plural(entries.length, 'entry', 'entries')}${folderMsg}. ` +
    `"Add all" keeps your vault and adds everything from the file as new items ` +
    `(names that already exist get a " (1)" suffix). "Replace all" swaps your whole vault for the file.`;
  document.getElementById('import-modal').classList.add('active');
}

function closeImportModal() {
  document.getElementById('import-modal').classList.remove('active');
  STATE.pendingImportEntries = null;
  STATE.pendingImportFolders = null;
}

// add = true: "Add all" - every imported entry/folder becomes a new item (fresh ids, " (n)"
// suffixes on collisions; see core/import-merge.js), so nothing is overwritten or skipped.
// add = false: "Replace all" (master-password gated) - the vault becomes the file's content.
async function applyImport(importedEntries, add, importedFolders = STATE.pendingImportFolders) {
  STATE.pendingImportFolders = null;
  const incomingFolders = Array.isArray(importedFolders) ? importedFolders : [];
  try {
    let result = null;
    await withVaultLock(async () => {
      const vault = await readFullVault();
      let entries;
      let folders;
      if (add) {
        result = addImportAsNew(vault.entries, vault._folders, importedEntries, incomingFolders);
        entries = result.entries;
        folders = result.folders;
      } else {
        entries = importedEntries;
        folders = incomingFolders;
        // No folder may point at an entry that isn't in the vault; one folder per entry.
        const ids = new Set(entries.map(e => e.id));
        folders = enforceSingleFolder(folders.map(f => ({ ...f, entryIds: (f.entryIds || []).filter(id => ids.has(id)) })));
      }
      await writeFullVault(entries, { _folders: folders });
      STATE.folders = folders;
    });
    renderHome(); // full re-render so imported tags appear in the tag block
    if (add) {
      const fMsg = result.addedFolders ? ` and ${plural(result.addedFolders, 'folder')}` : '';
      toast(`Imported ${plural(result.addedEntries, 'entry', 'entries')}${fMsg}`, 'success');
    } else {
      toast(`Vault replaced: ${plural(importedEntries.length, 'entry', 'entries')}`, 'success');
    }
  } catch {
    toast('Import error', 'error');
  }
}

// "Replace all" wipes every current entry, so it needs the same master-password gate as wipe/delete.
function confirmReplaceImport(importedEntries, importedFolders) {
  confirmWithMasterPassword(
    `Replace ALL ${STATE.entries.length} current entries with ${importedEntries.length} imported ones?`,
    () => applyImport(importedEntries, false, importedFolders)
  );
}

export { exportData, importData, closeImportModal, applyImport, confirmReplaceImport };
