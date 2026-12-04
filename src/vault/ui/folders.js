import { STATE } from '../state.js';
import { getAllTags } from '../core/filter.js';
import { toast, escHtml, escAttr, plural } from '../../shared/utils.js';
import { renderEntries } from './entries-render.js';
import { renderHome } from '../actions/filter-sync.js';
import { readFullVault, writeFullVault, withVaultLock } from '../io/vault-io.js';
import { confirmWithMasterPassword } from '../dialogs/mp-confirm.js';
import { moveEntriesToFolder, folderOf, folderNameError, FOLDER_NAME_MAX } from '../core/folder-membership.js';
import { setCharCounter } from './char-counter.js';

// Working copy of the folder being created/edited in the modal. Saved on save,
// discarded on cancel, so assignment works even for not-yet-saved folders.
let editingFolder = null;
let folderSearch = '';

function generateFolderId() {
  return 'folder_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
}

function openFolderModal(folderId = null) {
  const modal = document.getElementById('folder-modal');
  modal.classList.add('active');

  const titleEl = document.getElementById('folder-modal-title');
  const nameInput = document.getElementById('folder-name-input');
  const tagSelect = document.getElementById('folder-tag-select');
  const assignSearch = document.getElementById('folder-assign-search');

  if (folderId) {
    const folder = STATE.folders.find(f => f.id === folderId);
    if (!folder) return;
    editingFolder = { id: folder.id, name: folder.name, entryIds: [...folder.entryIds] };
    titleEl.textContent = 'Edit Folder';
    nameInput.value = folder.name;
  } else {
    editingFolder = { id: null, name: '', entryIds: [] };
    titleEl.textContent = 'New Folder';
    nameInput.value = '';
  }
  updateFolderNameState();

  if (assignSearch) assignSearch.value = '';
  renderFolderEntriesList();
  renderFolderAssignResults('');

  tagSelect.innerHTML = '<option value="">Select tag and press "Add Tag"</option>' +
    getAllTags().map(t => `<option value="${escAttr(t)}">${escHtml(t)}</option>`).join('');
  syncAddByTagButton();

  setTimeout(() => nameInput.focus(), 100);
}

function updateFolderNameState() {
  const nameInput = document.getElementById('folder-name-input');
  if (!nameInput) return;
  const name = nameInput.value.trim();
  const counter = document.getElementById('folder-name-counter');
  if (counter) setCharCounter(counter, name.length, FOLDER_NAME_MAX);
  // Live: only the length error; empty/duplicate are reported on save.
  const errEl = document.getElementById('folder-name-error');
  if (errEl) {
    const err = name.length > FOLDER_NAME_MAX ? folderNameError(name, STATE.folders, editingFolder?.id) : '';
    errEl.textContent = err;
    errEl.classList.toggle('hidden', !err);
  }
}

function renderFolderEntriesList() {
  const entriesArea = document.getElementById('folder-entries-area');
  if (!entriesArea) return;
  if (!editingFolder || !editingFolder.entryIds.length) {
    entriesArea.innerHTML = '<p class="empty-note">No entries assigned.</p>';
    return;
  }
  entriesArea.innerHTML = editingFolder.entryIds.map(id => {
    const entry = STATE.entries.find(e => e.id === id);
    const name = entry ? entry.name : 'Unknown';
    return `<div class="folder-entry-item">
      <span>${escHtml(name)}</span>
      <button type="button" class="btn-icon"
        data-action="folder-remove-entry" data-entry="${escAttr(id)}">✕</button>
    </div>`;
  }).join('');
}

// Manual assign: show up to 10 entries matching the query that aren't yet assigned.
// Empty query hides the list entirely.
function renderFolderAssignResults(query) {
  const box = document.getElementById('folder-assign-results');
  if (!box || !editingFolder) return;
  const q = (query || '').toLowerCase().trim();
  if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const matches = STATE.entries
    .filter(e => !editingFolder.entryIds.includes(e.id) && (e.name || '').toLowerCase().includes(q))
    .slice(0, 10);
  box.style.display = 'block';
  if (!matches.length) {
    box.innerHTML = '<p class="empty-note">No matches</p>';
    return;
  }
  box.innerHTML = matches.map(e => {
    // Entries in another folder move on save, so say where they are now.
    const currentId = folderOf(STATE.folders, e.id);
    const current = currentId && currentId !== editingFolder.id ? STATE.folders.find(f => f.id === currentId) : null;
    const hint = current ? ` <span class="folder-move-hint">(moves from ${escHtml(current.name)})</span>` : '';
    return `<div class="folder-entry-item">
    <span>${escHtml(e.name || 'Untitled')}${hint}</span>
    <button type="button" class="btn-icon"
      data-action="folder-assign-add" data-id="${escAttr(e.id)}">＋</button>
  </div>`;
  }).join('');
}

function refreshAssign() {
  renderFolderEntriesList();
  const s = document.getElementById('folder-assign-search');
  renderFolderAssignResults(s ? s.value : '');
}

function setFolderAssignSearch(query) {
  renderFolderAssignResults(query);
}

function addEntryToFolder(entryId) {
  if (!editingFolder) return;
  if (!editingFolder.entryIds.includes(entryId)) editingFolder.entryIds.push(entryId);
  refreshAssign();
}

function removeEntryFromFolder(entryId) {
  if (!editingFolder) return;
  editingFolder.entryIds = editingFolder.entryIds.filter(id => id !== entryId);
  refreshAssign();
}

function syncAddByTagButton() {
  document.getElementById('folder-add-by-tag-btn').disabled = !document.getElementById('folder-tag-select').value;
}

function addEntriesByTag() {
  if (!editingFolder) return;
  const tag = document.getElementById('folder-tag-select').value;
  if (!tag) return;
  // The select lowercases tags, so match case-insensitively to catch legacy
  // mixed-case tags (same policy as filterByTags).
  const tagKey = String(tag).toLowerCase();
  let added = 0;
  STATE.entries.forEach(e => {
    if ((e.tags || []).some(t => String(t).toLowerCase() === tagKey) && !editingFolder.entryIds.includes(e.id)) {
      editingFolder.entryIds.push(e.id);
      added++;
    }
  });
  refreshAssign();
  toast(`Added ${added} ${added === 1 ? 'entry' : 'entries'} with tag "${tag}"`, 'success');
}

function closeFolderModal() {
  document.getElementById('folder-modal').classList.remove('active');
  editingFolder = null;
}

async function saveFolder() {
  const rawName = document.getElementById('folder-name-input').value;
  const name = rawName.trim();
  if (rawName.startsWith(' ') && name) { toast('Folder name must not start with a space', 'error'); return; }
  if (!editingFolder) return;
  const nameErr = folderNameError(name, STATE.folders, editingFolder.id);
  if (nameErr) { toast(nameErr, 'error'); document.getElementById('folder-name-input')?.focus(); return; }

  let folderId = editingFolder.id;
  if (folderId) {
    const folder = STATE.folders.find(f => f.id === folderId);
    if (folder) { folder.name = name; folder.entryIds = []; }
  } else {
    folderId = generateFolderId();
    STATE.folders.push({ id: folderId, name, entryIds: [] });
  }
  // One folder per entry: entries assigned here leave whatever folder held them before.
  STATE.folders = moveEntriesToFolder(STATE.folders, folderId, editingFolder.entryIds);

  editingFolder = null;
  await persistFolders();
  closeFolderModal();
  renderFolderSidebar();
  renderEntries();
  toast('Folder saved', 'success');
}

function deleteFolder(folderId, withEntries = false) {
  const folder = STATE.folders.find(f => f.id === folderId);
  if (!folder) return;

  // Shared delete body: drop the assigned entries (when asked), remove the folder,
  // and persist. Empty folders delete at once; folders with entries need the master
  // password. One locked read-modify-write covers both removals.
  let removedCount = 0;
  const doDelete = async () => {
    try {
      await withVaultLock(async () => {
        const vault = await readFullVault();
        const removed = new Set(withEntries ? folder.entryIds : []);
        removedCount = removed.size;
        if (withEntries) vault.entries = vault.entries.filter(e => !removed.has(e.id));
        // Also remove the deleted entries from every other folder, or those folders
        // keep dangling ids and show wrong counts.
        STATE.folders = STATE.folders
          .filter(f => f.id !== folderId)
          .map(f => removed.size ? { ...f, entryIds: f.entryIds.filter(id => !removed.has(id)) } : f);
        await writeFullVault(vault.entries, { _folders: STATE.folders }); // also refreshes STATE.entries
      });
    } catch {
      toast('Error deleting folder', 'error');
      return;
    }
    if (STATE.activeFolderFilter === folderId) {
      STATE.activeFolderFilter = null;
    }
    if (withEntries) renderHome(); // full re-render so tag chips drop tags the deleted entries carried
    renderEntries();
    renderFolderSidebar();
    toast(withEntries ? `Folder and ${plural(removedCount, 'entry', 'entries')} deleted` : 'Folder deleted', 'success');
  };

  if (withEntries) {
    confirmWithMasterPassword(`Delete "${folder.name}" and all ${folder.entryIds.length} assigned entries?`, doDelete);
  } else {
    doDelete();
  }
}

// Sidebar 🗑: empty folders delete at once; folders with entries ask first.
// "Folder only" keeps them unfiled; "folder and entries" needs the master password.
let pendingFolderDeleteId = null;

function requestFolderDelete(folderId) {
  const folder = STATE.folders.find(f => f.id === folderId);
  if (!folder) return;
  const n = folder.entryIds.length;
  if (!n) { deleteFolder(folderId); return; }
  pendingFolderDeleteId = folderId;
  const noun = n === 1 ? 'entry' : 'entries';
  document.getElementById('folder-delete-title').textContent = `Delete "${folder.name}"`;
  document.getElementById('folder-delete-message').textContent =
    `This folder holds ${n} ${noun}. Delete only the folder (the ${noun} stay, without a folder), ` +
    `or delete the folder together with its ${n} ${noun}?`;
  document.getElementById('folder-delete-all-btn').textContent = `Delete folder and ${n} ${noun}`;
  document.getElementById('folder-delete-modal').classList.add('active');
}

function closeFolderDeleteModal() {
  const modal = document.getElementById('folder-delete-modal');
  if (!modal) return;
  modal.classList.remove('active');
  document.getElementById('folder-delete-message').textContent = '';
  pendingFolderDeleteId = null;
}

function confirmFolderDelete(withEntries) {
  const id = pendingFolderDeleteId;
  closeFolderDeleteModal();
  if (id) deleteFolder(id, withEntries);
}

async function persistFolders() {
  try {
    await withVaultLock(async () => {
      const vault = await readFullVault();
      vault._folders = STATE.folders;
      await writeFullVault(vault.entries, vault); // also marks the vault dirty
    });
  } catch {
    toast('Error saving folders', 'error');
  }
}

function setFolderSearch(query) {
  folderSearch = query || '';
  renderFolderSidebar();
}

function renderFolderSidebar() {
  const container = document.getElementById('folder-list-container');
  if (!container) return;

  if (!STATE.folders.length) {
    container.innerHTML = '<p class="folder-empty-note">No folders yet</p>';
    return;
  }

  const q = folderSearch.toLowerCase().trim();
  const folders = q ? STATE.folders.filter(f => (f.name || '').toLowerCase().includes(q)) : STATE.folders;
  if (!folders.length) {
    container.innerHTML = '<p class="folder-empty-note">No folders match</p>';
    return;
  }

  container.innerHTML = folders.map(f => {
    const active = STATE.activeFolderFilter === f.id;
    return `<div class="folder-sidebar-item ${active ? 'active' : ''}" data-action="folder-select" data-id="${escAttr(f.id)}">
      <span class="folder-sidebar-name" title="${escAttr(f.name)}">${escHtml(f.name)}</span>
      <span class="folder-sidebar-count">${f.entryIds.length}</span>
      <div class="folder-sidebar-actions">
        <button type="button" class="btn-icon"
          data-action="folder-edit" data-id="${escAttr(f.id)}">✏️</button>
        <button type="button" class="btn-icon danger"
          data-action="folder-delete" data-id="${escAttr(f.id)}">🗑</button>
      </div>
    </div>`;
  }).join('');
}

function selectFolder(folderId) {
  STATE.activeFolderFilter = STATE.activeFolderFilter === folderId ? null : folderId;
  STATE.pagination.page = 1;
  renderEntries();
  renderFolderSidebar();
}

function clearFolderFilter() {
  if (!STATE.activeFolderFilter) return;
  STATE.activeFolderFilter = null;
  STATE.pagination.page = 1;
  renderEntries();
  renderFolderSidebar();
}

// Below 1280px the sidebar collapses on its own so the list keeps full width.
// The toggle still opens it. Growing back past 1280 re-opens it, but only if it
// was auto-collapsed, never against the user's choice.
const NARROW_QUERY = '(max-width: 1279.98px)';
let autoCollapsed = false;
let narrowWired = false;

function applySidebar(open) {
  STATE.sidebarOpen = open;
  const sidebar = document.getElementById('sidebar');
  const main = document.getElementById('main-content');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  if (!sidebar || !main) return;
  sidebar.classList.toggle('collapsed', !open);
  main.classList.toggle('full-width', !open);
  if (toggleBtn) toggleBtn.textContent = open ? '◀' : '▶';
}

function onNarrowChange(narrow) {
  if (narrow && STATE.sidebarOpen) { autoCollapsed = true; applySidebar(false); }
  else if (!narrow && autoCollapsed) { autoCollapsed = false; applySidebar(true); }
}

function toggleSidebar() {
  autoCollapsed = false; // an explicit choice wins over the automatic one
  applySidebar(!STATE.sidebarOpen);
}

function initSidebar() {
  const mq = window.matchMedia ? window.matchMedia(NARROW_QUERY) : null;
  applySidebar(STATE.sidebarOpen);
  if (mq) {
    onNarrowChange(mq.matches);
    if (!narrowWired) {
      narrowWired = true;
      mq.addEventListener('change', e => onNarrowChange(e.matches));
    }
  }
}

export {
  openFolderModal, closeFolderModal, saveFolder, updateFolderNameState, deleteFolder,
  requestFolderDelete, closeFolderDeleteModal, confirmFolderDelete,
  addEntriesByTag, syncAddByTagButton, removeEntryFromFolder, addEntryToFolder,
  setFolderAssignSearch, setFolderSearch, renderFolderSidebar,
  selectFolder, clearFolderFilter, toggleSidebar, initSidebar
};
