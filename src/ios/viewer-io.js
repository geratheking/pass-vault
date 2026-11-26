import { vaultRequiresSecret } from '../shared/secrets.js';
import { STATE } from './state.js';
import { showScreen } from './screens.js';

function initFilePicker() {
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  if (!dropZone || !fileInput) return;

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  });
  fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) processFile(file);
  });
}

async function processFile(file) {
  const errEl = document.getElementById('file-error');
  errEl.textContent = '';
  STATE.fileName = file.name;

  try {
    const parsed = JSON.parse(await file.text());
    const blob = parsed.vault || parsed;
    if (!blob || !blob.salt || !blob.iv || !blob.data) {
      errEl.textContent = 'Invalid file format. This is not a vault export file.';
      return;
    }
    STATE.blob = blob;
    document.getElementById('secret-key-group').style.display = vaultRequiresSecret(blob) ? 'block' : 'none';
    showScreen('unlock-screen');
    document.getElementById('file-info').textContent = `File: ${STATE.fileName}`;
  } catch {
    errEl.textContent = 'Could not read the file. Make sure it is a .svault file.';
  }
}

export { initFilePicker };
