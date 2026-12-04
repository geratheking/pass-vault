import { escHtml, escAttr, formatDate, plural } from '../../shared/utils.js';
import { STATE } from '../state.js';
import {
  applyAllFilters, getPaginatedEntries, getTotalPages,
  getPreviewCandidates, prunePreviewSelection
} from '../core/filter.js';
import { normalizeLabel } from '../core/fields.js';
import { renderPagination } from './pagination.js';
import { entryIcon } from './app-ui.js';
import { sortEntries } from '../core/sort.js';
import { syncBatchUI } from '../actions/batch.js';
import { getCurrentSearch } from '../actions/filter-sync.js';
import { previewValue, renderTagsCell } from '../../shared/view-model/entries-render.js';
import { advancedFiltersActive, syncAdvIndicator } from './adv-indicator.js';

function renderEntries() {
  const search = getCurrentSearch();
  let filtered = applyAllFilters(STATE, search);
  // Deselect rows hidden by filters, so batch actions touch only what is shown.
  if (STATE.selectedIds.length) {
    const listed = new Set(filtered.map(e => e.id));
    STATE.selectedIds = STATE.selectedIds.filter(id => listed.has(id));
  }
  if (FEATURE_SORTING) {
    filtered = sortEntries(filtered);
    const sortSel = document.getElementById('sort-select');
    if (sortSel) sortSel.value = `${STATE.sort.field}:${STATE.sort.dir}`;
  }
  // Preview columns: drop any selected column that no longer exists in the filtered list.
  let previewKeys = [];
  let labelByKey = new Map();
  if (FEATURE_VIEWSETTINGS) {
    const candidates = getPreviewCandidates(filtered);
    STATE.viewSettings.previewFields = prunePreviewSelection(candidates, filtered.length, STATE.viewSettings.previewFields);
    previewKeys = STATE.viewSettings.previewFields;
    labelByKey = new Map(candidates.map(c => [c.key, c.label]));
  }

  if (FEATURE_FOLDERS) updateCurrentFolderLabel();
  const totalPages = getTotalPages(filtered);
  if (STATE.pagination.page > totalPages) STATE.pagination.page = Math.max(1, totalPages);
  const paged = getPaginatedEntries(filtered);
  // "Select all" only covers the current page, never rows on other pages.
  STATE.visibleIds = paged.map(e => e.id);

  const head = document.getElementById('entries-head');
  const list = document.getElementById('entries-list');
  document.getElementById('entries-count').textContent = plural(filtered.length, 'entry', 'entries');

  if (FEATURE_ADVANCEDSEARCH) syncAdvIndicator();

  if (paged.length === 0) {
    if (head) head.style.display = 'none';
    // Two empty states: vault empty shows "No entries yet" + add button;
    // filters hiding everything shows "Nothing found" + clear-all, never "No entries yet"
    // (that would look like the data is gone).
    const vaultEmpty = STATE.entries.length === 0;
    const filtersActive = !!search.trim() || STATE.activeTagFilters.length > 0 || !!STATE.activeFolderFilter
      || (FEATURE_ADVANCEDSEARCH && advancedFiltersActive());
    let action = '';
    if (vaultEmpty && !READONLY) {
      action = '<button class="btn btn-primary btn-sm" data-action="entry-new">＋ Add first entry</button>';
    } else if (filtersActive) {
      action = '<button class="btn btn-secondary btn-sm" data-action="filters-clear-all">Clear all filters</button>';
    }
    list.innerHTML = `
      <div class="empty-state">
        <div class="icon">${vaultEmpty ? '📋' : '🔍'}</div>
        <p>${vaultEmpty ? 'No entries yet' : 'Nothing found'}</p>
        ${action}
      </div>`;
    renderPagination(0);
    STATE.previewFlashKey = null;
    if (FEATURE_BATCHACTIONS) syncBatchUI();
    return;
  }

  if (head) {
    head.style.display = 'grid';
    head.className = `entries-head cols-${previewKeys.length}`;
    head.innerHTML = `
      <div class="eh-cell"></div>
      <div class="eh-cell">Name</div>
      ${previewKeys.map(k => `<div class="eh-cell" data-pkey="${escAttr(k)}">${escHtml(labelByKey.get(k) || k)}</div>`).join('')}
      <div class="eh-cell"></div>
      <div class="eh-cell">${FEATURE_FOLDERS ? 'Folder' : ''}</div>
      <div class="eh-cell">Tags</div>
      <div class="eh-cell"></div>`;
  }

  const dateMode = STATE.viewSettings.dateMode || 'created';
  const folderOfEntry = new Map(STATE.folders.flatMap(f => (f.entryIds || []).map(id => [id, f])));

  list.innerHTML = paged.map(e => {
    const safeId = escAttr(e.id);
    const selected = STATE.selectedIds.includes(e.id);
    const selectBox = FEATURE_BATCHACTIONS
      ? `<input type="checkbox" class="row-select" data-action="toggle-select" data-id="${safeId}"${selected ? ' checked' : ''}>`
      : '';
    const viewBtn = `<button class="btn-icon" title="View" data-action="view" data-id="${safeId}">👁</button>`;
    const editDel = READONLY ? '' : `
          <button class="btn-icon" title="Edit" data-action="edit" data-id="${safeId}">✏️</button>
          <button class="btn-icon" title="Delete" data-action="delete" data-id="${safeId}">🗑</button>`;

    const dateVal = dateMode === 'modified' ? e.updatedAt : e.createdAt;
    const dateText = dateVal ? formatDate(new Date(dateVal)) : '';

    const previewCells = previewKeys.map(k => {
      const f = (e.fields || []).find(f => !f.encrypted && normalizeLabel(f.label) === k);
      return `<div class="grid-cell preview-cell" data-pkey="${escAttr(k)}">${escHtml(previewValue(f))}</div>`;
    }).join('');

    return `
      <div class="entry-card entry-row cols-${previewKeys.length}${selected ? ' selected' : ''}" data-id="${safeId}" data-action="view">
        <div class="grid-cell check-cell">${selectBox}</div>
        <div class="grid-cell name-cell">
          <div class="icon">${entryIcon(e.name)}</div>
          <div class="name-date">
            <div class="name" title="${escAttr(e.name || 'Untitled')}">${escHtml(e.name || 'Untitled')}</div>
            <div class="meta">${escHtml(dateText)}</div>
          </div>
        </div>
        ${previewCells}
        <div class="grid-cell spacer-cell"></div>
        ${folderCell(FEATURE_FOLDERS && folderOfEntry.get(e.id))}
        <div class="grid-cell tags-cell" data-action="noop">${renderTagsCell(e.tags || [])}</div>
        <div class="grid-cell actions-cell">${viewBtn}${editDel}</div>
      </div>`;
  }).join('');

  renderPagination(filtered.length);
  flashPreviewColumn();
  if (FEATURE_BATCHACTIONS) syncBatchUI();
}

// Flash the column that just appeared after a preview-field toggle (1s CSS animation).
function flashPreviewColumn() {
  const key = STATE.previewFlashKey;
  STATE.previewFlashKey = null;
  if (!key) return;
  document.querySelectorAll('#entries-head [data-pkey], #entries-list .preview-cell[data-pkey]')
    .forEach(el => { if (el.dataset.pkey === key) el.classList.add('col-flash'); });
}

function folderCell(folder) {
  if (!folder) return '<div class="grid-cell folder-cell"></div>';
  return `<div class="grid-cell folder-cell" data-action="noop">
    <button type="button" class="entry-folder-chip" data-action="folder-open" data-id="${escAttr(folder.id)}"
      title="Open folder ${escAttr(folder.name)}">📁 ${escHtml(folder.name)}</button></div>`;
}

function updateCurrentFolderLabel() {
  const el = document.getElementById('page-title');
  if (!el) return;
  const folder = STATE.activeFolderFilter
    ? (STATE.folders || []).find(f => f.id === STATE.activeFolderFilter)
    : null;
  if (folder) {
    el.innerHTML = '<button type="button" class="page-title-back" data-action="folder-clear" title="Back to all entries">All entries</button>' +
      `<span class="page-title-sep">/</span><span class="page-title-folder">📁 ${escHtml(folder.name)}</span>`;
  } else {
    el.textContent = 'All entries';
  }
}

export { renderEntries };
