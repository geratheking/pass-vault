import { STATE } from '../state.js';
import { getFieldIcon, getFieldLabel, fieldHasValue, entryNameError, fieldLabelError, fieldValueError, isValidDateValue, ENTRY_NAME_MAX, VALUE_LIMITS } from '../core/fields.js';
import { setCharCounter } from './char-counter.js';
import { renderFieldValue } from './field-editors/index.js';
import { updateFieldPlaceholder } from './field-editors/shared.js';
import { applyEntryModalTabOrder } from './tab-order.js';
import { updateStrength } from './entry-modal.js';

// Save is enabled only when: name is valid, every field has a value, no field name is empty,
// every date is a real calendar date, and no value exceeds its type's cap. Over-limit
// content gets an inline red error under the offending field.
function updateSaveButtonState() {
  const saveBtn = document.querySelector('[data-action="entry-save"]');
  if (!saveBtn) return;
  const name = document.getElementById('entry-name')?.value || '';
  const nameValid = name.trim().length > 0 && !name.startsWith(' ');
  const nameErr = entryNameError(name);
  const nameErrEl = document.getElementById('entry-name-error');
  if (nameErrEl) { nameErrEl.textContent = nameErr; nameErrEl.classList.toggle('hidden', !nameErr); }
  const nameCounter = document.getElementById('entry-name-counter');
  if (nameCounter) setCharCounter(nameCounter, name.trim().length, ENTRY_NAME_MAX);

  const valuesOk = STATE.currentFields.length > 0 && STATE.currentFields.every(fieldHasValue);
  const namesOk = STATE.currentFields.every(f => (f.label || '').trim().length > 0);
  const datesOk = STATE.currentFields.every(f => f.type !== 'date' || isValidDateValue(f.value));

  let lengthsOk = true;
  for (const f of STATE.currentFields) {
    const err = fieldLabelError(f.label) || fieldValueError(f);
    if (err) lengthsOk = false;
    const rowEl = document.querySelector(`.field-row[data-field-id="${CSS.escape(f.id)}"]`);
    const errEl = rowEl?.querySelector('.field-length-error');
    if (errEl) { errEl.textContent = err; errEl.classList.toggle('hidden', !err); }
    const limit = VALUE_LIMITS[f.type];
    if (limit) {
      const counterEl = rowEl?.querySelector('.field-value-counter');
      if (counterEl) setCharCounter(counterEl, String(f.value || '').length, limit);
    }
  }

  // Save stays clickable: a click on an incomplete entry explains what is missing (toast) and
  // scrolls/focuses the blocking field (saveEntry). The flag only drives a subtle style cue.
  saveBtn.disabled = false;
  saveBtn.classList.toggle('is-incomplete', !(nameValid && !nameErr && valuesOk && namesOk && datesOk && lengthsOk));
}

function renderFieldRow(field) {
  const container = document.getElementById('dynamic-fields-container');
  const row = document.createElement('div');
  row.className = 'field-row';
  row.dataset.fieldId = field.id;

  row.addEventListener('dragover', (e) => {
    if (!draggedFieldId || draggedFieldId === field.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    row.classList.add('drag-over');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
  row.addEventListener('drop', (e) => {
    e.preventDefault();
    row.classList.remove('drag-over');
    reorderFields(draggedFieldId, field.id);
  });

  // Head: [grip] [type badge] [☐ Encrypted] [field name input] ...... [✕]
  const head = document.createElement('div');
  head.className = 'field-head';

  const handle = document.createElement('span');
  handle.className = 'field-drag-handle';
  handle.title = 'Drag to reorder';
  handle.setAttribute('draggable', 'true');
  handle.innerHTML = '<svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true"><circle cx="2" cy="3" r="1.3"/><circle cx="8" cy="3" r="1.3"/><circle cx="2" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="2" cy="13" r="1.3"/><circle cx="8" cy="13" r="1.3"/></svg>';
  handle.addEventListener('dragstart', (e) => {
    draggedFieldId = field.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', field.id);
    // Float a snapshot of the whole block under the cursor.
    try { e.dataTransfer.setDragImage(row, 20, 20); } catch (err) {}
    // Defer dimming so it doesn't affect the captured drag image.
    requestAnimationFrame(() => row.classList.add('dragging'));
  });
  handle.addEventListener('dragend', () => {
    draggedFieldId = null;
    row.classList.remove('dragging');
    document.querySelectorAll('.field-row.drag-over').forEach(r => r.classList.remove('drag-over'));
  });
  head.appendChild(handle);

  const typeBadge = document.createElement('span');
  typeBadge.className = 'field-type-badge';
  typeBadge.textContent = `${getFieldIcon(field.type)} ${getFieldLabel(field.type)}`;
  typeBadge.title = 'Field type';
  head.appendChild(typeBadge);

  // The value editor registers a mask/unmask function here so the "Encrypted"
  // checkbox can hide the value immediately (eye toggle reveals it for editing).
  let setMasked = null;

  const encToggle = document.createElement('label');
  encToggle.className = 'field-enc-toggle';
  encToggle.innerHTML = `<input type="checkbox" ${field.encrypted ? 'checked' : ''}> Encrypted`;
  head.appendChild(encToggle);

  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.className = 'input field-label-input';
  labelInput.value = field.label;
  labelInput.placeholder = 'Field name';
  labelInput.title = 'Field name';
  head.appendChild(labelInput);

  const spacer = document.createElement('span');
  spacer.className = 'field-head-spacer';
  head.appendChild(spacer);

  if (VALUE_LIMITS[field.type]) {
    const counter = document.createElement('span');
    counter.className = 'char-counter field-value-counter';
    head.appendChild(counter);
  }

  // ✕ instead of 🗑: the trash emoji is almost invisible at this size.
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-icon field-del-btn';
  delBtn.textContent = '✕';
  delBtn.title = 'Remove field';
  head.appendChild(delBtn);

  row.appendChild(head);

  const valueWrap = document.createElement('div');
  valueWrap.className = 'field-value-wrap';

  // The per-type editor. It may also place controls in the row head (table eye).
  setMasked = renderFieldValue(field, {
    row,
    valueWrap,
    api: { onValueChange: updateSaveButtonState },
  });

  // Wire up after the editor exists so its mask function is registered.
  encToggle.querySelector('input').addEventListener('change', (e) => {
    field.encrypted = e.target.checked;
    if (setMasked) setMasked(e.target.checked);
  });
  labelInput.addEventListener('input', (e) => {
    field.label = e.target.value;
    updateFieldPlaceholder(document.getElementById('entry-name')?.value, field, row);
    updateSaveButtonState();
  });
  delBtn.addEventListener('click', () => {
    STATE.currentFields = STATE.currentFields.filter(x => x.id !== field.id);
    renderAllFields();
    updateSaveButtonState();
  });

  row.appendChild(valueWrap);

  // Inline length-limit error slot (hidden until over the cap; filled by updateSaveButtonState).
  const lenErr = document.createElement('div');
  lenErr.className = 'field-length-error hidden';
  row.appendChild(lenErr);

  container.appendChild(row);
}

function clearDynamicFields() {
  const container = document.getElementById('dynamic-fields-container');
  container.innerHTML = '';
  STATE.currentFields = [];
}

// STATE.currentFields holds the field data and their order.
function renderAllFields() {
  const container = document.getElementById('dynamic-fields-container');
  if (!container) return;
  container.innerHTML = '';
  STATE.currentFields.forEach(f => renderFieldRow(f));
  updateStrength();
  // Adding/removing/reordering fields can change save validity (e.g. a new empty date field).
  updateSaveButtonState();
  applyEntryModalTabOrder();
}

let draggedFieldId = null;

function reorderFields(fromId, toId) {
  if (!fromId || fromId === toId) return;
  const arr = STATE.currentFields;
  const from = arr.findIndex(f => f.id === fromId);
  if (from < 0) return;
  const [moved] = arr.splice(from, 1);
  const to = arr.findIndex(f => f.id === toId);
  arr.splice(to < 0 ? arr.length : to, 0, moved);
  renderAllFields();
}

function collectFields() {
  return STATE.currentFields.map(f => ({
    ...f,
    label: (f.label || '').trim() || getFieldLabel(f.type),
  }));
}

export { updateSaveButtonState, renderFieldRow, clearDynamicFields, renderAllFields, reorderFields, collectFields };
