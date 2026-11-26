import { escHtml, escAttr, formatDate, plural } from '../../shared/utils.js';
import { STATE } from '../state.js';
import {
  applyAllFilters, getPaginatedEntries, getTotalPages,
  getPreviewCandidates, prunePreviewSelection
} from '../core/filter.js';
import { normalizeLabel } from '../../vault/core/fields.js';
import { renderPagination } from './pagination.js';
import { entryIcon } from './app-ui.js';
import { sortEntries } from '../core/sort.js';
import { previewValue, renderTagsCell } from '../../shared/view-model/entries-render.js';
import { getCurrentSearch } from './filter-sync.js';

function renderEntries() {
  const search = getCurrentSearch();
  let filtered = applyAllFilters(STATE, search);
  filtered = sortEntries(filtered);
  const sortSel = document.getElementById('sort-select');
  if (sortSel) sortSel.value = `${STATE.sort.field}:${STATE.sort.dir}`;
  STATE.visibleIds = filtered.map(e => e.id);

  // Drop any selected preview columns that no longer exist in the current list.
  let previewKeys = [];
  let labelByKey = new Map();
  const candidates = getPreviewCandidates(filtered);
  STATE.viewSettings.previewFields = prunePreviewSelection(candidates, filtered.length, STATE.viewSettings.previewFields);
  previewKeys = STATE.viewSettings.previewFields;
  labelByKey = new Map(candidates.map(c => [c.key, c.label]));

  updateCurrentFolderLabel();
  const totalPages = getTotalPages(filtered);
  if (STATE.pagination.page > totalPages) STATE.pagination.page = Math.max(1, totalPages);
  const paged = getPaginatedEntries(filtered);

  const list = document.getElementById('entries-list');
  const countEl = document.getElementById('entries-count');
  if (countEl) countEl.textContent = plural(filtered.length, 'entry', 'entries');

  if (paged.length === 0) {
    const hasFilter = search || STATE.activeTagFilters.length || STATE.activeFolderFilter;
    list.innerHTML = `
      <div class="empty-state">
        <div class="icon">${hasFilter ? '🔍' : '📋'}</div>
        <p>${hasFilter ? 'Nothing found' : 'No entries yet'}</p>
      </div>`;
    renderPagination(0);
    STATE.previewFlashKey = null;
    return;
  }

  const dateMode = STATE.viewSettings.dateMode || 'created';

  list.innerHTML = paged.map(e => {
    const safeId = escAttr(e.id);
    const dateVal = dateMode === 'modified' ? e.updatedAt : e.createdAt;
    const dateText = dateVal ? formatDate(new Date(dateVal)) : '';

    const previewItems = previewKeys.map(k => {
      const f = (e.fields || []).find(f => !f.encrypted && normalizeLabel(f.label) === k);
      return `<div class="ec-preview-item" data-pkey="${escAttr(k)}">
        <span class="ec-preview-label">${escHtml(labelByKey.get(k) || k)}</span>
        <span class="ec-preview-value">${escHtml(previewValue(f))}</span>
      </div>`;
    }).join('');

    const tags = (e.tags || []).length
      ? `<div class="ec-tags">${renderTagsCell(e.tags || [])}</div>`
      : '';

    return `
      <div class="entry-card" data-id="${safeId}" data-action="view">
        <div class="ec-top">
          <div class="name-cell">
            <div class="icon">${entryIcon(e.name)}</div>
            <div class="name-date">
              <div class="name" title="${escAttr(e.name || 'Untitled')}">${escHtml(e.name || 'Untitled')}</div>
              <div class="meta">${escHtml(dateText)}</div>
            </div>
          </div>
          <button class="btn-icon" title="View" data-action="view" data-id="${safeId}">👁</button>
        </div>
        ${previewItems ? `<div class="ec-preview">${previewItems}</div>` : ''}
        ${tags}
      </div>`;
  }).join('');

  renderPagination(filtered.length);
  flashPreviewColumn();
}

// Flash the new preview column for 1s after a toggle.
function flashPreviewColumn() {
  const key = STATE.previewFlashKey;
  STATE.previewFlashKey = null;
  if (!key) return;
  document.querySelectorAll('#entries-list .ec-preview-item[data-pkey]')
    .forEach(el => { if (el.dataset.pkey === key) el.classList.add('col-flash'); });
}

function updateCurrentFolderLabel() {
  const el = document.getElementById('page-title');
  if (!el) return;
  const folder = STATE.activeFolderFilter
    ? (STATE.folders || []).find(f => f.id === STATE.activeFolderFilter)
    : null;
  el.textContent = folder ? folder.name : 'All entries';
}

export { renderEntries };
