import { escHtml } from '../../shared/utils.js';
import { showScreen } from '../screens.js';
import { renderEntries } from './entries-render.js';
import { renderTagsFilterBar } from './tags-filter.js';
import { renderViewSettings } from './view-settings.js';
import { renderFolderSidebar } from './folders.js';

function showApp() {
  showScreen('vault-screen');
  renderFolderSidebar();
  renderTagsFilterBar();
  renderViewSettings();
  renderEntries();
}

function entryIcon(name) {
  const ch = (name || '?').trim().charAt(0).toUpperCase() || '🔑';
  return escHtml(ch);
}

export { showApp, entryIcon };
