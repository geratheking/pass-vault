// Event delegation: elements use data-action / data-change / data-input / data-keydown,
// and one set of document listeners dispatches to the handlers below.
// Optional features register inside `if (FEATURE_*)` blocks so esbuild drops them when off.

import { handleLogin, handleCreateVault, handleLogout, setSecretPanelMode, onLoginSecretKeyInput, updateMasterPasswordUI, updateConfirmMatch, backToLogin } from './auth/auth.js';
import { STATE } from './state.js';
import { saveVaultFile, loadVaultBlob, confirmDownload } from './io/vault-io.js';
import { settleChoice } from './dialogs/confirm.js';
import { exportData, importData, closeImportModal, applyImport, confirmReplaceImport } from './io/import-export.js';
import { exportForIOS } from './io/ios-export.js';
import {
  openEntryModal, closeEntryModal, openFieldPicker, saveEntry,
  requestCloseEntryModal, closeDiscardModal, confirmDiscardChanges,
  viewEntry, editEntry, deleteEntry, closeEntryView
} from './actions/entries.js';
import { openSettings, saveSettings, closeSettings } from './dialogs/settings.js';
import { onTimeoutChange, onAutosaveChange } from './ui/settings-ui.js';
import { changeMasterPassword, closeChangeMpModal, wipeAll, closeMpModal, confirmMpModal, confirmChangeMasterPassword } from './dialogs/mp-confirm.js';
import { closeFirstSaveModal, regenerateSecret, copyNewSecret, finishVaultCreate, onCustomSecretKeyInput } from './dialogs/secret-setup.js';
import { togglePasswordVisibility, removeTag, handleTagInput } from './ui/entry-modal.js';
import { updateSecretContinueState } from './ui/secret-ui.js';
import { toggleAdvancedSearch, toggleAdvField, onAdvSearchChange, setAdvFieldSearch, clearAdvFields } from './ui/advanced-search.js';
import { setTagSearch, toggleTagFilter, clearTagFilters } from './ui/tags-filter.js';
import { toggleViewField, setDateMode } from './ui/view-settings.js';
import { changePage, changePageSize } from './ui/pagination.js';
import { setSearchQuery, renderHome, clearAllFilters } from './actions/filter-sync.js';
import {
  openFolderModal, closeFolderModal, saveFolder, updateFolderNameState,
  requestFolderDelete, closeFolderDeleteModal, confirmFolderDelete,
  addEntriesByTag, syncAddByTagButton, removeEntryFromFolder, addEntryToFolder,
  setFolderAssignSearch, setFolderSearch, selectFolder, clearFolderFilter, toggleSidebar
} from './ui/folders.js';
import { setSort } from './core/sort.js';
import { toggleSelect, toggleSelectAll, clearSelection, batchDelete, batchMove } from './actions/batch.js';
import { delegate } from '../shared/dom-delegate.js';
import { toggleReveal } from '../shared/view-model/view-entry.js';
import { formatSecretLive } from '../shared/secrets.js';

const CLICK = {
  login: () => handleLogin(),
  'create-vault': () => handleCreateVault(),
  'save-file': () => saveVaultFile(),
  'confirm-download': () => confirmDownload(),
  'confirm-choice': (el) => settleChoice(Number(el.dataset.index)),
  'settings-open': () => openSettings(),
  'settings-save': () => saveSettings(),
  'settings-close': () => closeSettings(),
  logout: () => handleLogout(),
  'entry-new': () => openEntryModal(),
  'entry-close': () => requestCloseEntryModal(),
  'discard-keep': () => closeDiscardModal(),
  'discard-confirm': () => confirmDiscardChanges(),
  'entry-save': () => saveEntry(),
  'field-picker-open': () => openFieldPicker(),
  'view-close': () => closeEntryView(),
  'filters-clear-all': () => clearAllFilters(),
  'page-prev': () => changePage(-1),
  'page-next': () => changePage(1),
  'secret-mode': (el) => setSecretPanelMode(el.dataset.mode),
  'secret-regenerate': () => regenerateSecret(),
  'secret-copy': () => copyNewSecret(),
  'secret-continue': () => finishVaultCreate(),
  'secret-back': () => backToLogin(),
  'mp-close': () => closeMpModal(),
  'mp-confirm': () => confirmMpModal(),
  'change-mp-open': () => changeMasterPassword(),
  'change-mp-close': () => closeChangeMpModal(),
  'change-mp-confirm': () => confirmChangeMasterPassword(),
  'first-save-close': () => closeFirstSaveModal(),
  // Close settings only after the wipe lands (wipeAll stays pending if the user cancels).
  wipe: async () => { await wipeAll(); closeSettings(); },
  'pw-toggle': (el) => togglePasswordVisibility(el.dataset.target, el),
  view: (el) => viewEntry(el.dataset.id),
  edit: (el) => editEntry(el.dataset.id),
  delete: (el) => deleteEntry(el.dataset.id),
  'tag-remove': (el) => removeTag(Number(el.dataset.index)),
  reveal: (el) => toggleReveal(el),
};

const CHANGE = {
  'page-size': (el) => changePageSize(el.value),
  'secret-check': () => updateSecretContinueState(),
  'settings-timeout': () => onTimeoutChange(),
  'settings-autosave': () => onAutosaveChange(),
};

const INPUT = {
  search: (el) => setSearchQuery(el.value),
  'login-secret-key': () => onLoginSecretKeyInput(),
  // Secret-key inputs in the MP-confirm / change-MP dialogs: same live formatting as login.
  'secret-format': (el) => { el.value = formatSecretLive(el.value); },
  'custom-secret-key': () => onCustomSecretKeyInput(),
  'master-password': () => updateMasterPasswordUI(),
  'confirm-password': () => updateConfirmMatch(),
};

const KEYDOWN = {
  tags: (el, e) => handleTagInput(e),
  'mp-confirm': (el, e) => { if (e.key === 'Enter') confirmMpModal(); },
  'change-mp-confirm': (el, e) => { if (e.key === 'Enter') confirmChangeMasterPassword(); },
  // Login screen: Enter submits - create on a fresh file, login on an existing vault.
  'login-enter': (el, e) => { if (e.key === 'Enter') { loadVaultBlob() ? handleLogin() : handleCreateVault(); } },
  'secret-enter': (el, e) => { if (e.key === 'Enter' && loadVaultBlob()) handleLogin(); },
};

if (FEATURE_IMPORTEXPORT) {
  CLICK.export = () => exportData();
  CLICK['import-open'] = () => document.getElementById('import-file').click();
  CLICK['import-close'] = () => closeImportModal();
  CHANGE.import = (el, e) => importData(e);
  // closeImportModal() clears the pending import, so grab entries + folders first.
  CLICK['import-merge'] = async () => {
    const entries = STATE.pendingImportEntries;
    const folders = STATE.pendingImportFolders;
    closeImportModal();
    if (entries) await applyImport(entries, true, folders);
  };
  CLICK['import-replace'] = () => {
    const entries = STATE.pendingImportEntries;
    const folders = STATE.pendingImportFolders;
    closeImportModal();
    if (entries) confirmReplaceImport(entries, folders);
  };
}

if (FEATURE_IOSEXPORT) {
  CLICK['ios-export'] = () => exportForIOS();
}

if (FEATURE_FILTERING) {
  CLICK['clear-tags'] = () => clearTagFilters();
  CLICK['tag-filter'] = (el) => toggleTagFilter(el.dataset.tag);
  INPUT['tag-search'] = (el) => setTagSearch(el.value);
}

if (FEATURE_ADVANCEDSEARCH) {
  CLICK['adv-toggle'] = () => toggleAdvancedSearch();
  CLICK['adv-fields-clear'] = () => clearAdvFields();
  INPUT['adv-field-search'] = (el) => setAdvFieldSearch(el.value);
  CHANGE['adv-field'] = (el) => toggleAdvField(el.dataset.label);
  CHANGE['adv-date'] = () => onAdvSearchChange();
}

if (FEATURE_VIEWSETTINGS) {
  CLICK['view-field'] = (el) => toggleViewField(el.dataset.label);
  CLICK['date-mode'] = (el) => setDateMode(el.dataset.mode);
}

if (FEATURE_SORTING) {
  CHANGE.sort = (el) => { setSort(el.value); renderHome(); };
}

if (FEATURE_BATCHACTIONS) {
  CLICK['toggle-select'] = (el) => toggleSelect(el.dataset.id);
  CLICK['select-all'] = () => toggleSelectAll();
  CLICK['batch-clear'] = () => clearSelection();
  CLICK['batch-delete'] = () => batchDelete();
  CHANGE['batch-move'] = (el) => batchMove(el.value);
}

if (FEATURE_FOLDERS) {
  CLICK['folder-new'] = () => openFolderModal();
  CLICK['folder-close'] = () => closeFolderModal();
  CLICK['folder-save'] = () => saveFolder();
  CLICK['folder-add-by-tag'] = () => addEntriesByTag();
  CHANGE['folder-tag'] = () => syncAddByTagButton();
  CLICK['sidebar-toggle'] = () => toggleSidebar();
  CLICK['folder-select'] = (el) => selectFolder(el.dataset.id);
  CLICK['folder-clear'] = () => clearFolderFilter();
  CLICK['folder-open'] = (el) => { if (STATE.activeFolderFilter !== el.dataset.id) selectFolder(el.dataset.id); };
  CLICK['folder-edit'] = (el) => openFolderModal(el.dataset.id);
  CLICK['folder-delete'] = (el) => requestFolderDelete(el.dataset.id);
  CLICK['folder-delete-close'] = () => closeFolderDeleteModal();
  CLICK['folder-delete-keep'] = () => confirmFolderDelete(false);
  CLICK['folder-delete-all'] = () => confirmFolderDelete(true);
  CLICK['folder-remove-entry'] = (el) => removeEntryFromFolder(el.dataset.entry);
  CLICK['folder-assign-add'] = (el) => addEntryToFolder(el.dataset.id);
  INPUT['folder-search'] = (el) => setFolderSearch(el.value);
  INPUT['folder-assign-search'] = (el) => setFolderAssignSearch(el.value);
  INPUT['folder-name'] = () => updateFolderNameState();
}

function bindDelegatedEvents() {
  delegate({ CLICK, CHANGE, INPUT, KEYDOWN });
}

export { bindDelegatedEvents };
