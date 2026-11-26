import { escHtml, escAttr } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { getAllTags } from '../core/filter.js';
import { renderHome } from './filter-sync.js';

function renderTagsFilterBar() {
  const container = document.getElementById('tags-filter-chips');
  if (!container) return;
  const allTags = getAllTags();
  container.innerHTML = allTags.map(tag => {
    const active = STATE.activeTagFilters.includes(tag);
    return `<span class="tag-chip ${active ? 'active' : ''}" data-action="tag-filter" data-tag="${escAttr(tag)}">${escHtml(tag)}</span>`;
  }).join('');
  const clearBtn = document.getElementById('clear-tags-btn');
  if (clearBtn) clearBtn.style.display = STATE.activeTagFilters.length ? 'inline-flex' : 'none';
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

export { renderTagsFilterBar, toggleTagFilter, clearTagFilters };
