import { toast } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { renderEntryView, clearHiddenValues } from '../../shared/view-model/view-entry.js';

function viewEntry(id) {
  const e = STATE.entries.find(en => en.id === id);
  if (!e) { toast('Entry not found', 'error'); return; }

  renderEntryView(e);

  document.getElementById('view-modal').classList.add('active');
}

function closeViewModal() {
  const modal = document.getElementById('view-modal');
  if (modal) modal.classList.remove('active');
  const body = document.getElementById('view-body');
  if (body) body.innerHTML = '';
  clearHiddenValues();
}

export { viewEntry, closeViewModal };
