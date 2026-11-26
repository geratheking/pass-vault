// iOS export: downloads the encrypted vault blob as a .svault for the hosted iOS viewer.
// Kept separate from import-export.js (JSON backup) even though both wrap loadVaultBlob():
// different purpose, format, consumer, and feature flag (iosExport vs importExport).
import { toast, downloadBlob } from '../../shared/utils.js';
import { STATE } from '../state.js';
import { loadVaultBlob } from './vault-io.js';

function exportForIOS() {
  if (!STATE.keyMaterial && !DEV) { toast('Login to vault first', 'error'); return; }
  try {
    const blob = loadVaultBlob();
    if (!blob) { toast('Vault not found', 'error'); return; }
    const payload = { version: 1, vault: blob };
    const out = new Blob([JSON.stringify(payload)], { type: 'application/octet-stream' });
    downloadBlob('vault-ios.svault', out, 'iOS file downloaded');
  } catch {
    toast('Export error', 'error');
  }
}

export { exportForIOS };
