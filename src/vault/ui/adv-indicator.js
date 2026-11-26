// Imports only STATE so the list renderer can call it on every render without importing
// the advanced-search module (that would create a circular import).
import { STATE } from '../state.js';

function advancedFiltersActive() {
  const a = STATE.advancedSearch || {};
  return (a.inFields || []).length > 0 || !!a.dateFrom || !!a.dateTo;
}

function syncAdvIndicator() {
  const btn = document.getElementById('search-adv-toggle');
  const active = advancedFiltersActive();
  if (btn) {
    btn.classList.toggle('active', active);
    btn.title = active ? 'Advanced search - filters active' : 'Advanced search';
  }
  const warn = document.getElementById('adv-date-warning');
  if (warn) {
    const { dateFrom, dateTo } = STATE.advancedSearch || {};
    const reversed = !!dateFrom && !!dateTo && dateFrom > dateTo; // ISO yyyy-mm-dd dates compare as strings
    warn.textContent = reversed ? '“From” is after “To” - no entry can match this range.' : '';
    warn.classList.toggle('hidden', !reversed);
  }
}

export { advancedFiltersActive, syncAdvIndicator };
