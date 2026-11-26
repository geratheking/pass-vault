import { initFilePicker } from './viewer-io.js';
import { handleUnlock } from './auth.js';
import { closeViewModal } from './ui/view-entry.js';
import { bindDelegatedEvents } from './dom-events.js';
import { wireAutoLock } from './session.js';
import { onAdvSearchChange } from './ui/advanced-search.js';

function wireAdvSearchListeners() {
  const dateFrom = document.getElementById('adv-date-from');
  const dateTo = document.getElementById('adv-date-to');
  const dateMode = document.getElementById('adv-date-mode');
  if (dateFrom) dateFrom.addEventListener('change', onAdvSearchChange);
  if (dateTo) dateTo.addEventListener('change', onAdvSearchChange);
  if (dateMode) dateMode.addEventListener('change', onAdvSearchChange);
}

(function init() {
  initFilePicker();
  bindDelegatedEvents();
  wireAutoLock();
  wireAdvSearchListeners();

  const onEnter = (id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') handleUnlock(); });
  };
  onEnter('master-password');
  onEnter('secret-key');

  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeViewModal(); });
})();
