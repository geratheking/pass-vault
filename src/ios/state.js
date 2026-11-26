import { defaultViewState } from '../shared/state-defaults.js';

const STATE = {
  entries: [],            // all decrypted entries (same key name as the vault's STATE.entries)
  blob: null,             // the encrypted blob from the .svault file
  fileName: '',
  folders: [],
  sidebarOpen: true,
  ...defaultViewState(),
};

export { STATE };
