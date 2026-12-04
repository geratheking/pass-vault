import { advFieldListsHtml } from '../../shared/view-model/adv-fields.js';
import { STATE } from '../state.js';
import { getAllNonEncryptedFieldLabels } from '../core/filter.js';
import { renderHome } from '../actions/filter-sync.js';

let fieldQuery = '';

function renderAdvancedSearchFields() {
  const available = document.getElementById('adv-fields-checks');
  const selected = document.getElementById('adv-fields-selected');
  if (!available || !selected) return;
  const html = advFieldListsHtml(getAllNonEncryptedFieldLabels(), STATE.advancedSearch.inFields, fieldQuery);
  available.innerHTML = html.available;
  selected.innerHTML = html.selected;
  document.getElementById('adv-fields-selected-count').textContent = html.selectedCount ? ` (${html.selectedCount})` : '';
  document.getElementById('adv-fields-clear').classList.toggle('hidden', !html.selectedCount);
}

function setAdvFieldSearch(value) {
  fieldQuery = value;
  renderAdvancedSearchFields();
}

function applyAdvFields() {
  STATE.pagination.page = 1;
  renderAdvancedSearchFields();
  renderHome();
}

function toggleAdvField(label) {
  const idx = STATE.advancedSearch.inFields.indexOf(label);
  if (idx >= 0) STATE.advancedSearch.inFields.splice(idx, 1);
  else STATE.advancedSearch.inFields.push(label);
  applyAdvFields();
}

function clearAdvFields() {
  STATE.advancedSearch.inFields.length = 0;
  applyAdvFields();
}

// Clicks in the search box keep the panel open: it refines that same search.
function onOutsideMousedown(e) {
  if (!e.target.closest('.header-search')) closeAdvancedSearch();
}

function onEscape(e) {
  if (e.key === 'Escape') closeAdvancedSearch();
}

function openAdvancedSearch() {
  document.getElementById('advanced-search-panel').style.display = 'block';
  fieldQuery = '';
  document.getElementById('adv-field-search').value = '';
  renderAdvancedSearchFields();
  syncAdvSearchUI();
  document.addEventListener('mousedown', onOutsideMousedown);
  document.addEventListener('keydown', onEscape);
}

function closeAdvancedSearch() {
  const panel = document.getElementById('advanced-search-panel');
  if (panel) panel.style.display = 'none';
  document.removeEventListener('mousedown', onOutsideMousedown);
  document.removeEventListener('keydown', onEscape);
}

function toggleAdvancedSearch() {
  const panel = document.getElementById('advanced-search-panel');
  if (panel.style.display === 'block') closeAdvancedSearch();
  else openAdvancedSearch();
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

export { renderAdvancedSearchFields, toggleAdvField, setAdvFieldSearch, clearAdvFields, toggleAdvancedSearch, syncAdvSearchUI, onAdvSearchChange };
