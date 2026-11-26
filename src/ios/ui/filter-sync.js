import { STATE } from '../state.js';
import { renderEntries } from './entries-render.js';
import { renderTagsFilterBar } from './tags-filter.js';
import { renderViewSettings } from './view-settings.js';
import { renderFolderSidebar } from './folders.js';

function renderHome() {
  renderEntries();
  renderTagsFilterBar();
  renderViewSettings();
  renderFolderSidebar();
}

function setSearchQuery(query) {
  STATE.searchQuery = query;
  const searchInput = document.getElementById('search-input');
  if (searchInput) searchInput.value = query;
  STATE.pagination.page = 1;
  renderHome();
}

// Use STATE.searchQuery, but fall back to the input value (it can be ahead mid-typing).
function getCurrentSearch() {
  return STATE.searchQuery || (document.getElementById('search-input')?.value || '');
}

export { renderHome, setSearchQuery, getCurrentSearch };
