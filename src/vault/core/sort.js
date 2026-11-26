import { STATE } from '../state.js';
import { sortEntries as sortEntriesPure, applySortSpec } from '../../shared/view-model/sort.js';

function sortEntries(entries) {
  return sortEntriesPure(entries, STATE.sort);
}

// value format: "<field>:<dir>", e.g. "name:asc". Sets state only.
function setSort(value) {
  applySortSpec(STATE, value);
}

export { sortEntries, setSort };
