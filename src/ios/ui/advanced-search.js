import { escHtml, escAttr } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { getAllNonEncryptedFieldLabels } from '../core/filter.js';
import { renderHome } from './filter-sync.js';

function renderAdvancedSearchFields() {
  const container = document.getElementById('adv-fields-checks');
  if (!container) return;
  const labels = getAllNonEncryptedFieldLabels(); // list of {key, label}; key is trimmed and lowercased
  container.innerHTML = labels.map(({ key, label }) => {
    const checked = STATE.advancedSearch.inFields.includes(key);
    return `<label><input type="checkbox" value="${escAttr(key)}" ${checked ? 'checked' : ''}
      data-change="adv-field" data-label="${escAttr(key)}">${escHtml(label)}</label>`;
  }).join('');
}

function toggleAdvField(label) {
  const idx = STATE.advancedSearch.inFields.indexOf(label);
  if (idx >= 0) STATE.advancedSearch.inFields.splice(idx, 1);
  else STATE.advancedSearch.inFields.push(label);
  STATE.pagination.page = 1;
  renderHome();
}

function toggleAdvancedSearch() {
  const panel = document.getElementById('advanced-search-panel');
  if (panel.style.display === 'none' || !panel.style.display) {
    panel.style.display = 'block';
    renderAdvancedSearchFields();
    syncAdvSearchUI();
  } else {
    panel.style.display = 'none';
  }
}

function syncAdvSearchUI() {
  const dateFrom = document.getElementById('adv-date-from');
  const dateTo = document.getElementById('adv-date-to');
  const dateMode = document.getElementById('adv-date-mode');
  if (dateFrom) dateFrom.value = STATE.advancedSearch.dateFrom;
  if (dateTo) dateTo.value = STATE.advancedSearch.dateTo;
  if (dateMode) dateMode.value = STATE.advancedSearch.dateMode;
}

function onAdvSearchChange() {
  const dateFrom = document.getElementById('adv-date-from');
  const dateTo = document.getElementById('adv-date-to');
  const dateMode = document.getElementById('adv-date-mode');
  if (dateFrom) STATE.advancedSearch.dateFrom = dateFrom.value;
  if (dateTo) STATE.advancedSearch.dateTo = dateTo.value;
  if (dateMode) STATE.advancedSearch.dateMode = dateMode.value;
  STATE.pagination.page = 1;
  renderHome();
}

export { renderAdvancedSearchFields, toggleAdvField, toggleAdvancedSearch, syncAdvSearchUI, onAdvSearchChange };
