import { plural } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { applyAllFilters, getTotalPages } from '../core/filter.js';
import { renderHome, getCurrentSearch } from '../actions/filter-sync.js';

function renderPagination(filteredCount) {
  const info = document.getElementById('pagination-info');
  const prevBtn = document.getElementById('page-prev-btn');
  const nextBtn = document.getElementById('page-next-btn');
  const pageNumbers = document.getElementById('page-numbers');
  const pageSizeSelect = document.getElementById('page-size-select');

  if (!info) return;

  const { page, pageSize } = STATE.pagination;
  const totalPages = getTotalPages(filteredCount);

  if (pageSize === -1) {
    info.textContent = `Showing all ${plural(filteredCount, 'entry', 'entries')}`;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    pageNumbers.textContent = '';
  } else {
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, filteredCount);
    info.textContent = filteredCount
      ? `Showing ${start}–${end} of ${filteredCount}`
      : 'No entries';
    prevBtn.disabled = page <= 1;
    nextBtn.disabled = page >= totalPages;
    pageNumbers.textContent = `Page ${page} of ${totalPages}`;
  }

  if (pageSizeSelect) pageSizeSelect.value = String(pageSize);
}

function changePage(delta) {
  const search = getCurrentSearch();
  const totalPages = getTotalPages(applyAllFilters(STATE, search));
  const newPage = STATE.pagination.page + delta;
  if (newPage < 1 || newPage > totalPages) return;
  STATE.pagination.page = newPage;
  renderHome();
}

function changePageSize(size) {
  STATE.pagination.pageSize = parseInt(size, 10);
  STATE.pagination.page = 1;
  renderHome();
}

export { renderPagination, changePage, changePageSize };
