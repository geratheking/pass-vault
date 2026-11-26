import { escHtml, escAttr } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { getAllTags } from '../core/filter.js';
import { renderHome } from '../actions/filter-sync.js';

// The tag-search query is set at runtime, like searchQuery. It only controls which
// chips are visible; active tag filters stay applied even when their chip is hidden.
function renderTagsFilterBar() {
  const container = document.getElementById('tags-filter-chips');
  if (!container) return;
  const q = (STATE.tagSearchQuery || '').trim().toLowerCase();
  const allTags = getAllTags();
  const tags = q ? allTags.filter(t => t.toLowerCase().includes(q)) : allTags;
  container.innerHTML = tags.length
    ? tags.map(tag => {
        const active = STATE.activeTagFilters.includes(tag);
        return `<span class="tag-chip ${active ? 'active' : ''}" data-action="tag-filter" data-tag="${escAttr(tag)}">${escHtml(tag)}</span>`;
      }).join('')
    : (q ? '<span class="tag-search-empty">No matching tags</span>' : '');
  const clearBtn = document.getElementById('clear-tags-btn');
  if (clearBtn) clearBtn.style.display = STATE.activeTagFilters.length ? 'inline-flex' : 'none';
}

function setTagSearch(query) {
  STATE.tagSearchQuery = query;
  renderTagsFilterBar(); // chip visibility only, no entry re-render needed
}

function toggleTagFilter(tag) {
  const idx = STATE.activeTagFilters.indexOf(tag);
  if (idx >= 0) STATE.activeTagFilters.splice(idx, 1);
  else STATE.activeTagFilters.push(tag);
  STATE.pagination.page = 1;
  renderHome();
}

function clearTagFilters() {
  STATE.activeTagFilters = [];
  STATE.pagination.page = 1;
  renderHome();
}

export { renderTagsFilterBar, setTagSearch, toggleTagFilter, clearTagFilters };
