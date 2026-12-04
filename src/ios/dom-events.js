import { handleUnlock, resetAll, onUnlockSecretKeyInput } from './auth.js';
import { viewEntry, closeViewModal } from './ui/view-entry.js';
import { toggleTagFilter, clearTagFilters } from './ui/tags-filter.js';
import { toggleViewField, setDateMode } from './ui/view-settings.js';
import { changePage, changePageSize } from './ui/pagination.js';
import { selectFolder, setFolderSearch } from './ui/folders.js';
import { toggleAdvancedSearch, toggleAdvField, setAdvFieldSearch, clearAdvFields } from './ui/advanced-search.js';
import { setSearchQuery, renderHome } from './ui/filter-sync.js';
import { setSort } from './core/sort.js';
import { delegate } from '../shared/dom-delegate.js';
import { toggleReveal } from '../shared/view-model/view-entry.js';

const CLICK = {
  unlock: () => handleUnlock(),
  reset: () => resetAll(),
  'view-close': () => closeViewModal(),
  view: (el) => viewEntry(el.dataset.id),
  reveal: (el) => toggleReveal(el),
  'tag-filter': (el) => toggleTagFilter(el.dataset.tag),
  'clear-tags': () => clearTagFilters(),
  'view-field': (el) => toggleViewField(el.dataset.label),
  'date-mode': (el) => setDateMode(el.dataset.mode),
  'page-prev': () => changePage(-1),
  'page-next': () => changePage(1),
  'folder-select': (el) => selectFolder(el.dataset.id),
  'adv-toggle': () => toggleAdvancedSearch(),
  'adv-fields-clear': () => clearAdvFields(),
  'pw-toggle': (el) => {
    const input = document.getElementById(el.dataset.target);
    if (!input) return;
    if (input.type === 'password') { input.type = 'text'; el.textContent = '🙈'; }
    else { input.type = 'password'; el.textContent = '👁'; }
  },
};

const CHANGE = {
  sort: (el) => { setSort(el.value); renderHome(); },
  'page-size': (el) => changePageSize(el.value),
  'adv-field': (el) => toggleAdvField(el.dataset.label),
};

const INPUT = {
  search: (el) => setSearchQuery(el.value),
  'folder-search': (el) => setFolderSearch(el.value),
  'adv-field-search': (el) => setAdvFieldSearch(el.value),
  'secret-key': () => onUnlockSecretKeyInput(),
};

function bindDelegatedEvents() {
  delegate({ CLICK, CHANGE, INPUT });
}

export { bindDelegatedEvents };
