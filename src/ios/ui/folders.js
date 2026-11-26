import { escHtml, escAttr } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { renderEntries } from './entries-render.js';

let folderSearch = '';

function setFolderSearch(query) {
  folderSearch = query || '';
  renderFolderSidebar();
}

function renderFolderSidebar() {
  const container = document.getElementById('folder-chips');
  if (!container) return;

  if (!STATE.folders.length) {
    container.innerHTML = '';
    const bar = document.getElementById('folder-bar');
    if (bar) bar.style.display = 'none';
    return;
  }
  const bar = document.getElementById('folder-bar');
  if (bar) bar.style.display = '';

  const q = folderSearch.toLowerCase().trim();
  const folders = q ? STATE.folders.filter(f => (f.name || '').toLowerCase().includes(q)) : STATE.folders;

  const allChip = `<span class="folder-chip ${STATE.activeFolderFilter ? '' : 'active'}" data-action="folder-select" data-id="">All</span>`;
  const chips = folders.map(f => {
    const active = STATE.activeFolderFilter === f.id;
    return `<span class="folder-chip ${active ? 'active' : ''}" data-action="folder-select" data-id="${escAttr(f.id)}" title="${escAttr(f.name)}">
      <span class="folder-chip-icon" aria-hidden="true">📁</span>${escHtml(f.name)} <span class="folder-chip-count">${f.entryIds.length}</span>
    </span>`;
  }).join('');

  container.innerHTML = allChip + chips;
}

function selectFolder(folderId) {
  // The "All" chip (empty id) or clicking the active folder clears the filter.
  STATE.activeFolderFilter = (!folderId || STATE.activeFolderFilter === folderId) ? null : folderId;
  STATE.pagination.page = 1;
  renderEntries();
  renderFolderSidebar();
}

export { renderFolderSidebar, selectFolder, setFolderSearch };
