import { escHtml } from '../../shared/utils.js';
import { updateFileIndicator, updateDirtyPill } from '../io/vault-io.js';
import { startSessionTimer } from '../auth/session.js';
import { renderEntries } from './entries-render.js';
import { renderTagsFilterBar } from './tags-filter.js';
import { renderViewSettings } from './view-settings.js';
import { renderFolderSidebar, initSidebar } from './folders.js';

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'flex';
  updateFileIndicator();
  updateDirtyPill();
  if (FEATURE_FOLDERS) { initSidebar(); renderFolderSidebar(); }
  if (FEATURE_FILTERING) renderTagsFilterBar();
  if (FEATURE_VIEWSETTINGS) renderViewSettings();
  renderEntries();
  if (FEATURE_SESSIONMANAGER) startSessionTimer();
}

function clearSensitiveFields() {
  const container = document.getElementById('dynamic-fields-container');
  if (container) {
    container.querySelectorAll('.field-value-input').forEach(inp => { inp.value = ''; });
  }
  const mp = document.getElementById('mp-input');
  if (mp) mp.value = '';
  const mps = document.getElementById('mp-secret-input');
  if (mps) mps.value = '';
  const viewBody = document.getElementById('view-body');
  if (viewBody) viewBody.innerHTML = '';
}

function entryIcon(name) {
  const ch = (name || '?').trim().charAt(0).toUpperCase() || '🔑';
  return escHtml(ch);
}

export { showApp, clearSensitiveFields, entryIcon };
