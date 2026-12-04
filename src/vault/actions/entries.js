import { STATE } from '../state.js';
import { toast } from '../../shared/utils.js';
import { touchSession } from '../auth/session.js';
import { getEntryById, readFullVault, writeFullVault, withVaultLock } from '../io/vault-io.js';
import { confirmWithMasterPassword } from '../dialogs/mp-confirm.js';
import { renderEntryTagChips, updateStrength } from '../ui/entry-modal.js';
import { renderHome } from './filter-sync.js';
import { createField, getFieldLabel, fieldHasValue, entryNameError, fieldLabelError, fieldValueError, isValidDateValue } from '../core/fields.js';
import { renderEntryView, clearHiddenValues } from '../../shared/view-model/view-entry.js';
import { renderFieldRow, clearDynamicFields, collectFields, updateSaveButtonState } from '../ui/field-row.js';
import { closeFieldPicker } from '../ui/field-picker.js';
import { applyEntryModalTabOrder, clearEntryModalTabOrder } from '../ui/tab-order.js';
import { updateFieldPlaceholder } from '../ui/field-editors/shared.js';
import { moveEntriesToFolder } from '../core/folder-membership.js';

// Bumped on every open/close. A late save only closes the modal if it is still the same session,
// so it can't wipe a newer draft opened while the save was still writing.
let entryModalSession = 0;

// "Add new Entry" pressed inside a folder: the new entry goes into that folder on save.
let newEntryFolderId = null;

function showEntryFolderNote(folder) {
  const note = document.getElementById('entry-folder-note');
  if (!note) return;
  note.textContent = folder ? `📁 Will be added to the folder “${folder.name}”` : '';
  note.classList.toggle('hidden', !folder);
}

async function openEntryModal(id = null) {
  entryModalSession++;
  touchSession();
  closeFieldPicker();
  document.getElementById('entry-modal').classList.add('active');
  document.getElementById('entry-modal-title').textContent = id ? 'Edit Entry' : 'New Entry';
  document.getElementById('entry-id').value = id || '';
  document.getElementById('entry-name').value = '';
  clearDynamicFields();
  const folder = (!id && FEATURE_FOLDERS && STATE.activeFolderFilter)
    ? (STATE.folders || []).find(f => f.id === STATE.activeFolderFilter) : null;
  newEntryFolderId = folder ? folder.id : null;
  showEntryFolderNote(folder);

  if (id) {
    const e = await getEntryById(id);
    if (!e) { closeEntryModal(); toast('Entry not found', 'error'); return; }
    document.getElementById('entry-name').value = e.name || '';
    STATE.currentTags = [...(e.tags || [])];
    // Deep-clone: table fields have nested columns/rows arrays that must not
    // share memory with the decrypted payload.
    STATE.currentFields = (e.fields || []).map(f => structuredClone(f));
    STATE.currentFields.forEach(f => renderFieldRow(f));
  } else {
    STATE.currentTags = [];
    STATE.currentFields = [
      createField('text', 'Login', ''),
      createField('password', 'Password', ''),
    ];
    STATE.currentFields.forEach(f => renderFieldRow(f));
  }

  const nameInput = document.getElementById('entry-name');
  nameInput.oninput = () => {
    const titleEl = document.getElementById('entry-modal-title');
    titleEl.textContent = nameInput.value.trim() || (id ? 'Edit Entry' : 'New Entry');
    titleEl.title = nameInput.value.trim(); // full name when the title is clamped
    // The entry name feeds every field's placeholder, so refresh them (only while empty).
    document.querySelectorAll('#dynamic-fields-container .field-row').forEach(row => {
      const f = STATE.currentFields.find(x => x.id === row.dataset.fieldId);
      if (f) updateFieldPlaceholder(nameInput.value, f, row);
    });
    updateSaveButtonState();
  };
  nameInput.oninput();

  renderEntryTagChips();
  updateStrength();
  updateSaveButtonState();
  applyEntryModalTabOrder();
  draftSnapshot = currentDraft();
  // Don't steal focus from a field already clicked within the delay.
  setTimeout(() => {
    if (!document.getElementById('entry-modal').contains(document.activeElement)) nameInput.focus();
  }, 100);
}

// The draft as the user sees it (name, fields with values, tags, a half-typed tag).
// Compared against the snapshot taken when the modal opened.
let draftSnapshot = null;

function currentDraft() {
  return JSON.stringify({
    n: document.getElementById('entry-name')?.value || '',
    f: STATE.currentFields,
    t: STATE.currentTags,
    p: document.getElementById('tags-input')?.value || '',
  });
}

// The entry dialog is open with typed changes that aren't saved yet (used by beforeunload).
function hasUnsavedDraft() {
  return draftSnapshot !== null && document.getElementById('entry-modal').classList.contains('active')
    && currentDraft() !== draftSnapshot;
}

// Cancel / ✕: close at once when nothing changed, otherwise ask first.
// Escape never closes the entry modal (see main.js), so a stray Esc can't lose a draft.
function requestCloseEntryModal() {
  if (!document.getElementById('entry-modal').classList.contains('active')) return;
  if (draftSnapshot !== null && currentDraft() !== draftSnapshot) {
    document.getElementById('discard-modal').classList.add('active');
    setTimeout(() => document.getElementById('discard-keep-btn')?.focus(), 50);
    return;
  }
  closeEntryModal();
}

function closeDiscardModal() {
  document.getElementById('discard-modal').classList.remove('active');
}

function confirmDiscardChanges() {
  closeDiscardModal();
  closeEntryModal();
}

function closeEntryModal() {
  entryModalSession++;
  draftSnapshot = null;
  newEntryFolderId = null;
  showEntryFolderNote(null);
  closeDiscardModal();
  document.getElementById('entry-modal').classList.remove('active');
  clearEntryModalTabOrder();
  closeFieldPicker();
  clearDynamicFields();
}

function editEntry(id) {
  closeEntryView();
  openEntryModal(id);
}

// Point the user at the field that blocks Save: scroll it into view inside the modal (its body
// is the scroll container), focus the right input and flash a highlight.
function flagBlocker(target, focusSelector) {
  if (!target) return;
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const focusEl = focusSelector ? target.querySelector(focusSelector) : target;
  if (focusEl && focusEl.focus) focusEl.focus({ preventScroll: true });
  target.classList.remove('save-blocker');
  void target.offsetWidth; // restart the animation on repeated clicks
  target.classList.add('save-blocker');
  setTimeout(() => target.classList.remove('save-blocker'), 1600);
}

const rowOf = (fld) => document.querySelector(`.field-row[data-field-id="${CSS.escape(fld.id)}"]`);
const VALUE_INPUTS = '.field-value-input, .field-time-input, .tbl-cell-input, .bip39-word-input, .tbl-col-input';
const firstEmptyInput = (row) =>
  [...row.querySelectorAll(VALUE_INPUTS)].find(i => !i.value.trim()) || row.querySelector(VALUE_INPUTS);

async function saveEntry() {
  touchSession();
  const id = document.getElementById('entry-id').value;
  const nameInput = document.getElementById('entry-name');
  const rawName = nameInput.value;
  const name = rawName.trim();

  if (!name) { toast('Enter a name', 'error'); flagBlocker(nameInput); return; }
  if (rawName.startsWith(' ')) { toast('Name must not start with a space', 'error'); flagBlocker(nameInput); return; }
  const nameErr = entryNameError(name);
  if (nameErr) { toast(`Entry name: ${nameErr}`, 'error'); flagBlocker(nameInput); return; }

  if (!STATE.currentFields.length) {
    toast('Add at least one field', 'error');
    flagBlocker(document.querySelector('#entry-modal .add-field-btn'));
    return;
  }

  const emptyLabel = STATE.currentFields.find(fl => !(fl.label || '').trim());
  if (emptyLabel) { toast('Every field needs a name', 'error'); flagBlocker(rowOf(emptyLabel), '.field-label-input'); return; }

  const emptyField = STATE.currentFields.find(fl => !fieldHasValue(fl));
  if (emptyField) {
    const label = (emptyField.label || '').trim() || getFieldLabel(emptyField.type);
    const dateMissingTime = emptyField.type === 'date' && emptyField.withTime && String(emptyField.value || '').trim();
    toast(
      emptyField.type === 'bip39' ? `"${label}" needs all ${emptyField.wordCount} words`
        : dateMissingTime ? `"${label}" needs a time (or untick "Include time")`
        : `"${label}" needs a value`,
      'error');
    const row = rowOf(emptyField);
    if (row) { flagBlocker(row); firstEmptyInput(row)?.focus({ preventScroll: true }); }
    return;
  }

  const badDate = STATE.currentFields.find(fl => fl.type === 'date' && !isValidDateValue(fl.value));
  if (badDate) {
    toast(`"${(badDate.label || '').trim()}" needs a valid date`, 'error');
    flagBlocker(rowOf(badDate), 'input[type=date]');
    return;
  }

  const badLenField = STATE.currentFields.find(fl => fieldLabelError(fl.label) || fieldValueError(fl));
  if (badLenField) {
    const label = (badLenField.label || '').trim() || getFieldLabel(badLenField.type);
    toast(`"${label}": ${fieldLabelError(badLenField.label) || fieldValueError(badLenField)}`, 'error');
    flagBlocker(rowOf(badLenField), fieldLabelError(badLenField.label) ? '.field-label-input' : VALUE_INPUTS);
    return;
  }

  // The draft is now being saved, so closing the modal while the write runs is not "discarding".
  draftSnapshot = currentDraft();
  const fields = collectFields();
  const now = new Date().toISOString();
  const entry = {
    id: id || crypto.randomUUID().replace(/-/g, ''),
    name,
    fields,
    tags: [...STATE.currentTags],
    updatedAt: now,
  };

  // Run the read-modify-write under the vault lock so it can't interleave with another save
  // (double-clicked Save) or any other mutation (folders, deletes, import).
  const session = entryModalSession;
  const folderId = id ? null : newEntryFolderId;
  await withVaultLock(async () => {
    try {
      const vault = await readFullVault();
      const entries = vault.entries.slice();

      if (id) {
        const idx = entries.findIndex(e => e.id === id);
        if (idx >= 0) {
          entry.createdAt = entries[idx].createdAt || now;
          entries[idx] = entry;
        } else {
          entry.createdAt = now;
          entries.unshift(entry);
        }
      } else {
        entry.createdAt = now;
        entries.unshift(entry);
      }
      // A new entry made while a folder was open goes into that folder (if it still exists).
      const folder = folderId ? STATE.folders.find(f => f.id === folderId) : null;
      const folders = folder ? moveEntriesToFolder(STATE.folders, folder.id, [entry.id]) : null;
      await writeFullVault(entries, folders ? { _folders: folders } : null);
      if (folders) STATE.folders = folders;
      if (session === entryModalSession) closeEntryModal();
      renderHome(); // full re-render: entry list + tag chips (new tags appear) + view settings + folders
      toast(id ? 'Entry updated' : folder ? `Entry created in “${folder.name}”` : 'Entry created', 'success');
    } catch {
      toast('Error saving', 'error');
    }
  });
}

async function viewEntry(id) {
  touchSession();
  const e = await getEntryById(id);
  if (!e) { toast('Entry not found', 'error'); return; }

  renderEntryView(e);

  document.getElementById('view-edit-btn').onclick = () => { closeEntryView(); editEntry(id); };
  const delBtn = document.getElementById('view-delete-btn');
  if (delBtn) delBtn.onclick = () => { closeEntryView(); deleteEntry(id); };
  document.getElementById('view-modal').classList.add('active');
}

function closeEntryView() {
  document.getElementById('view-modal').classList.remove('active');
  document.getElementById('view-body').innerHTML = '';
  clearHiddenValues();
}

function deleteEntry(id) {
  if (!STATE.keyMaterial && !DEV) return;
  confirmWithMasterPassword('Delete this entry?', async () => {
    await withVaultLock(async () => {
      const vault = await readFullVault();
      vault.entries = vault.entries.filter(e => e.id !== id);
      (STATE.folders || []).forEach(f => { f.entryIds = f.entryIds.filter(fid => fid !== id); });
      await writeFullVault(vault.entries, { _folders: STATE.folders });
    });
    renderHome(); // full re-render so tag chips drop tags no entry carries anymore
    toast('Entry deleted', 'success');
  });
}

function wireEntryViewOutsideClose() {
  const overlay = document.getElementById('view-modal');
  if (!overlay || overlay.dataset.outsideWired) return;
  overlay.dataset.outsideWired = '1';
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay && overlay.classList.contains('active')) closeEntryView();
  });
}

export { requestCloseEntryModal, closeDiscardModal, confirmDiscardChanges, hasUnsavedDraft };
export { openEntryModal, closeEntryModal, editEntry, saveEntry, viewEntry, closeEntryView, deleteEntry, closeFieldPicker, wireEntryViewOutsideClose };
export { openFieldPicker } from '../ui/field-picker.js';
