import { STATE } from '../state.js';
import { touchSession } from '../auth/session.js';
import { renderEntries } from '../ui/entries-render.js';
import { renderTagsFilterBar } from '../ui/tags-filter.js';
import { renderViewSettings } from '../ui/view-settings.js';
import { renderFolderSidebar } from '../ui/folders.js';
import { renderAdvancedSearchFields } from '../ui/advanced-search.js';

function renderHome() {
  touchSession();
  renderEntries();
  if (FEATURE_FILTERING) renderTagsFilterBar();
  if (FEATURE_VIEWSETTINGS) renderViewSettings();
  if (FEATURE_FOLDERS) renderFolderSidebar();
}

function setSearchQuery(query) {
  STATE.searchQuery = query;
  const searchInput = document.getElementById('search-input');
  if (searchInput) searchInput.value = query;
  STATE.pagination.page = 1;
  renderHome();
}

// Resolve the current search query: STATE holds it, but the input can hold a
// newer value mid-typing, so fall back to the input.
function getCurrentSearch() {
  return STATE.searchQuery || (document.getElementById('search-input')?.value || '');
}

// Reset every filter at once (search, tags, folder, advanced fields + dates).
// Sort, page size and preview columns are view settings, not filters, and stay.
function clearAllFilters() {
  STATE.searchQuery = '';
  STATE.activeTagFilters = [];
  STATE.activeFolderFilter = null;
  STATE.advancedSearch = { ...STATE.advancedSearch, inFields: [], dateFrom: '', dateTo: '' };
  STATE.pagination.page = 1;
  ['search-input', 'adv-date-from', 'adv-date-to'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  if (FEATURE_ADVANCEDSEARCH) renderAdvancedSearchFields();
  renderHome();
}

export { renderHome, setSearchQuery, getCurrentSearch, clearAllFilters };
