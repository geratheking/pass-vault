import { STATE } from '../state.js';
import { escHtml, escAttr, toast, plural } from '../../shared/utils.js';
import { readFullVault, writeFullVault, withVaultLock } from '../io/vault-io.js';
import { renderEntries } from '../ui/entries-render.js';
import { renderFolderSidebar } from '../ui/folders.js';
import { confirmWithMasterPassword } from '../dialogs/mp-confirm.js';
import { renderHome } from './filter-sync.js';
import { moveEntriesToFolder } from '../core/folder-membership.js';

function toggleSelect(id) {
  const i = STATE.selectedIds.indexOf(id);
  if (i >= 0) STATE.selectedIds.splice(i, 1);
  else STATE.selectedIds.push(id);
  renderEntries();
}

function toggleSelectAll() {
  const vis = STATE.visibleIds || [];
  const allSelected = vis.length > 0 && vis.every(id => STATE.selectedIds.includes(id));
  if (allSelected) {
    STATE.selectedIds = STATE.selectedIds.filter(id => !vis.includes(id));
  } else {
    const set = new Set(STATE.selectedIds);
    vis.forEach(id => set.add(id));
    STATE.selectedIds = [...set];
  }
  renderEntries();
}

function clearSelection() {
  STATE.selectedIds = [];
  renderEntries();
}

// "“Gmail”, “Bank” and 3 more" - names in the delete confirmation, so the user sees what goes.
function describeEntries(ids, max = 5) {
  const clip = s => (s.length > 40 ? s.slice(0, 39) + '…' : s);
  const names = ids.map(id => `“${clip(STATE.entries.find(e => e.id === id)?.name || 'Untitled')}”`);
  return names.slice(0, max).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '');
}

function batchDelete() {
  const ids = [...STATE.selectedIds];
  if (!ids.length) return;
  confirmWithMasterPassword(`Delete ${plural(ids.length, 'selected entry', 'selected entries')}: ${describeEntries(ids)}?`, async () => {
    await withVaultLock(async () => {
      const vault = await readFullVault();
      vault.entries = vault.entries.filter(e => !ids.includes(e.id));
      (STATE.folders || []).forEach(f => { f.entryIds = f.entryIds.filter(id => !ids.includes(id)); });
      await writeFullVault(vault.entries, { _folders: STATE.folders });
    });
    STATE.selectedIds = [];
    renderHome(); // re-render everything so tag chips drop tags no entry carries anymore
    toast(`Deleted ${plural(ids.length, 'entry', 'entries')}`, 'success');
  });
}

async function batchMove(folderId) {
  if (!folderId || !STATE.selectedIds.length) return;
  const folder = (STATE.folders || []).find(f => f.id === folderId);
  if (!folder) return;
  const ids = [...STATE.selectedIds];
  await withVaultLock(async () => {
    // An entry lives in at most one folder, so it leaves its previous folder.
    STATE.folders = moveEntriesToFolder(STATE.folders, folderId, ids);
    const vault = await readFullVault();
    await writeFullVault(vault.entries, { _folders: STATE.folders });
  });
  const n = ids.length;
  STATE.selectedIds = [];
  renderEntries();
  if (FEATURE_FOLDERS) renderFolderSidebar();
  toast(`Moved ${plural(n, 'entry', 'entries')} to "${folder.name}"`, 'success');
}

function syncBatchUI() {
  const n = STATE.selectedIds.length;
  const bar = document.getElementById('batch-bar');
  if (bar) {
    const off = n === 0;
    bar.classList.toggle('has-selection', !off);
    bar.querySelectorAll('[data-action="batch-delete"], [data-action="batch-clear"]')
      .forEach(b => { b.disabled = off; });
    const moveSel = document.getElementById('batch-move-select');
    if (moveSel) moveSel.disabled = off;
  }
  const cnt = document.getElementById('batch-count');
  if (cnt) cnt.textContent = `${n} selected`;
  const selAll = document.getElementById('select-all-check');
  if (selAll) {
    const vis = STATE.visibleIds || [];
    selAll.checked = vis.length > 0 && vis.every(id => STATE.selectedIds.includes(id));
  }
  const mv = document.getElementById('batch-move-select');
  if (mv) {
    mv.innerHTML = '<option value="">Move to folder…</option>' +
      (STATE.folders || []).map(f => `<option value="${escAttr(f.id)}" title="${escAttr(f.name)}">${escHtml(f.name)}</option>`).join('');
    mv.value = '';
  }
}

export { toggleSelect, toggleSelectAll, clearSelection, batchDelete, batchMove, syncBatchUI };
