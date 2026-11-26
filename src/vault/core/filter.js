// Vault adapter over the shared filter pipeline (shared/view-model/filter.js, also used by
// the iOS viewer). It binds the vault's STATE; the shared logic keeps the two apps in sync.
import { STATE } from '../state.js';
import * as vm from '../../shared/view-model/filter.js';

// Tags are lowercase everywhere (input lowercases in entry-modal.js); legacy mixed-case data
// folds into the same chip so "Work" and "work" don't split.
function getAllTags() {
  return vm.getAllTags(STATE.entries);
}

// Field names ignore casing: "Login" and "login" merge into one option.
function getAllNonEncryptedFieldLabels() {
  return vm.getAllNonEncryptedFieldLabels(STATE.entries);
}

function getPreviewCandidates(entries) {
  return vm.getPreviewCandidates(entries);
}

function visiblePreviewCandidates(candidates, listLength) {
  return vm.visiblePreviewCandidates(candidates, listLength);
}

function prunePreviewSelection(candidates, listLength, selection) {
  return vm.prunePreviewSelection(candidates, listLength, selection);
}

function applyAllFilters(stateSlice, query) {
  return vm.applyAllFilters(stateSlice.entries, stateSlice, query);
}

function getPaginatedEntries(filtered) {
  return vm.getPaginatedEntries(filtered, STATE.pagination);
}

function getTotalPages(totalItems) {
  return vm.getTotalPages(totalItems, STATE.pagination);
}

export {
  getAllTags, getAllNonEncryptedFieldLabels,
  getPreviewCandidates, visiblePreviewCandidates, prunePreviewSelection,
  applyAllFilters, getPaginatedEntries, getTotalPages
};
