import { DEFAULT_SETTINGS } from '../shared/crypto.js';
import { defaultViewState } from '../shared/state-defaults.js';

const STATE = {
  keyMaterial: null,
  vaultUsesSecret: false, // false until login; set from the blob in unlockWithCredentials
  entries: [],
  settings: { ...DEFAULT_SETTINGS },
  sessionExpiry: 0,
  currentTags: [],
  currentFields: [],
  dirty: false,
  pendingImportEntries: null,
  folders: [],
  sidebarOpen: true,
  selectedIds: [],
  // Home-page view state (search, tags, folder, sort, pagination, preview).
  // Defaults are shared with the iOS viewer via defaultViewState().
  ...defaultViewState(),
};

// Private values, not part of STATE. Access them only via the getter/setter pairs below.
const priv = {
  sessionTimer: null,
  fileHandle: null,
  pendingCreate: null,
  pendingNewSecret: null,
  secretPanelMode: 'random',
  settingsSnapshot: null,
  pendingMpAction: null,
  originalHtml: null,
};

export { STATE };

export function setFileHandle(handle) { priv.fileHandle = handle; }
export function getFileHandle() { return priv.fileHandle; }
export function setSessionTimer(timer) { priv.sessionTimer = timer; }
export function getSessionTimer() { return priv.sessionTimer; }
export function setPendingCreate(val) { priv.pendingCreate = val; }
export function getPendingCreate() { return priv.pendingCreate; }
export function setPendingNewSecret(val) { priv.pendingNewSecret = val; }
export function getPendingNewSecret() { return priv.pendingNewSecret; }
export function setSecretPanelMode(mode) { priv.secretPanelMode = mode; }
export function getSecretPanelMode() { return priv.secretPanelMode; }
export function setSettingsSnapshot(val) { priv.settingsSnapshot = val; }
export function getSettingsSnapshot() { return priv.settingsSnapshot; }
export function setPendingMpAction(val) { priv.pendingMpAction = val; }
export function getPendingMpAction() { return priv.pendingMpAction; }
export function setOriginalHtml(html) { priv.originalHtml = html; }
export function getOriginalHtml() { return priv.originalHtml; }
