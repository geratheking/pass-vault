/* Positive tabindex is scoped to the open modal and cleared on close so it can't
   leak into the rest of the page's tab order. */

function applyEntryModalTabOrder() {
  const modal = document.getElementById('entry-modal');
  if (!modal) return;
  clearEntryModalTabOrder();
  // Keep the header ✕ out of the cycle so name is first and Save last.
  const closeBtn = modal.querySelector('.modal-header .btn-icon');
  if (closeBtn) closeBtn.tabIndex = -1;

  const stops = [];
  const push = (el) => { if (el && !stops.includes(el)) stops.push(el); };
  const rows = [...modal.querySelectorAll('#dynamic-fields-container .field-row')];

  push(document.getElementById('entry-name'));
  for (const r of rows) {
    push(r.querySelector('.field-label-input'));
    if (r.querySelector('.tbl-col-input')) {
      // Table: column names first, then the cell grid (document order).
      r.querySelectorAll('.tbl-col-input').forEach(push);
      r.querySelectorAll('.tbl-cell-input').forEach(push);
    } else {
      r.querySelectorAll('.field-value-input, .bip39-word-input').forEach(push);
    }
    r.querySelectorAll(
      '.field-enc-toggle input[type=checkbox], .field-time-check input[type=checkbox], ' +
      'select.select, .bip39-eye, .field-eye-btn, .tbl-addcol, .tbl-x, .tbl-addrow'
    ).forEach(push);
    push(r.querySelector('.field-del-btn'));
  }
  push(modal.querySelector('.add-field-btn'));
  push(document.getElementById('tags-input'));
  modal.querySelectorAll('.modal-footer button').forEach(push);

  stops.forEach((el, i) => { el.tabIndex = i + 1; el.setAttribute('data-tabseq', '1'); });
}

function clearEntryModalTabOrder() {
  const modal = document.getElementById('entry-modal');
  if (!modal) return;
  modal.querySelectorAll('[data-tabseq]').forEach(el => el.removeAttribute('tabindex'));
}

export { applyEntryModalTabOrder, clearEntryModalTabOrder };
