// Sort logic for the iOS viewer. Uses the shared sort code (same as the vault) with viewer STATE.
import { STATE } from '../state.js';
import { sortEntries as sortEntriesPure, applySortSpec } from '../../shared/view-model/sort.js';

function sortEntries(entries) {
  return sortEntriesPure(entries, STATE.sort);
}

// value is "<field>:<dir>", e.g. "name:asc". This only updates STATE.
function setSort(value) {
  applySortSpec(STATE, value);
}

export { sortEntries, setSort };
