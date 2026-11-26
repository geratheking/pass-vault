import { escHtml, escAttr } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { applyAllFilters, getPreviewCandidates, visiblePreviewCandidates } from '../core/filter.js';
import { renderHome, getCurrentSearch } from './filter-sync.js';

// Cards stack vertically, so more preview fields fit than in the vault table: allow 5.
const MAX_PREVIEW_FIELDS = 5;

function getFilteredEntries() {
  const search = getCurrentSearch();
  return applyAllFilters(STATE, search);
}

function renderViewSettings() {
  const container = document.getElementById('view-settings-chips');
  if (!container) return;
  const filtered = getFilteredEntries();
  const visible = visiblePreviewCandidates(getPreviewCandidates(filtered), filtered.length);
  container.innerHTML = visible.map(c => {
    const active = STATE.viewSettings.previewFields.includes(c.key);
    return `<span class="view-setting-chip ${active ? 'active' : ''}" data-action="view-field" data-label="${escAttr(c.key)}">${escHtml(c.label)}</span>`;
  }).join('');

  const mode = STATE.viewSettings.dateMode || 'created';
  ['created', 'modified'].forEach(m => {
    const btn = document.getElementById(`date-mode-${m}`);
    if (btn) btn.classList.toggle('active', m === mode);
  });
}

// Toggle a preview column. At the limit, the oldest one is dropped.
function toggleViewField(key) {
  const sel = STATE.viewSettings.previewFields;
  const idx = sel.indexOf(key);
  if (idx >= 0) {
    sel.splice(idx, 1);
  } else {
    if (sel.length >= MAX_PREVIEW_FIELDS) sel.shift();
    sel.push(key);
    STATE.previewFlashKey = key;
  }
  renderHome();
}

function setDateMode(mode) {
  if (STATE.viewSettings.dateMode === mode) return;
  STATE.viewSettings.dateMode = mode;
  renderHome();
}

export { renderViewSettings, toggleViewField, setDateMode };
