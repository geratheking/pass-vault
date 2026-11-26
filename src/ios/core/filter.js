// Filter logic for the iOS viewer. Uses the shared filter code (same as the vault) with viewer STATE.
import { STATE } from '../state.js';
import * as vm from '../../shared/view-model/filter.js';

function getAllTags() {
  return vm.getAllTags(STATE.entries);
}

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
