import { createEyeToggle } from './shared.js';
import { applyEntryModalTabOrder } from '../tab-order.js';

/* BIP-39 editor: word-count selector + one input per word. Pasting a phrase fills the words in order. */

function renderBip39Editor(field, ctx) {
  const { valueWrap, api } = ctx;
  const validCounts = [12, 15, 18, 21, 24];
  let words = (field.value || '').trim().split(/\s+/).filter(Boolean);
  if (!validCounts.includes(field.wordCount)) {
    field.wordCount = validCounts.includes(words.length) ? words.length : 12;
  }

  const wrap = document.createElement('div');
  wrap.className = 'bip39-wrap';

  const controls = document.createElement('div');
  controls.className = 'bip39-controls';
  const lbl = document.createElement('span');
  lbl.className = 'bip39-controls-label';
  lbl.textContent = 'Words:';
  const sel = document.createElement('select');
  sel.className = 'select';
  validCounts.forEach(n => {
    const o = document.createElement('option');
    o.value = String(n);
    o.textContent = String(n);
    if (n === field.wordCount) o.selected = true;
    sel.appendChild(o);
  });
  // Shown only when the field is encrypted. Wired up after the grid exists.
  const grid = document.createElement('div');
  grid.className = 'bip39-grid';

  let masked = !!field.encrypted;
  const setWordsType = () => {
    grid.querySelectorAll('.bip39-word-input').forEach(i => { i.type = masked ? 'password' : 'text'; });
  };
  const { btn: eye, setMasked: applyMasked } = createEyeToggle({
    className: 'bip39-eye',
    title: 'Show / hide all words',
    getMasked: () => masked,
    setMasked: (on) => { masked = !!on; setWordsType(); },
    hideWhenUnmasked: true,
    tabIndex: 0,
  });

  const status = document.createElement('span');
  status.className = 'bip39-status';
  controls.appendChild(lbl);
  controls.appendChild(sel);
  controls.appendChild(eye);
  controls.appendChild(status);
  wrap.appendChild(controls);
  wrap.appendChild(grid);

  const commit = () => {
    const inputs = grid.querySelectorAll('.bip39-word-input');
    const vals = [...inputs].map(i => i.value.trim().toLowerCase());
    field.value = vals.join(' ').trim();
    const filled = vals.filter(Boolean).length;
    status.textContent = `${filled}/${field.wordCount}`;
    status.style.color = filled === field.wordCount ? 'var(--success)' : 'var(--text3)';
    api.onValueChange();
  };

  const buildGrid = () => {
    grid.innerHTML = '';
    words = (field.value || '').trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < field.wordCount; i++) {
      const cell = document.createElement('div');
      cell.className = 'bip39-cell';
      const num = document.createElement('span');
      num.className = 'bip39-num';
      num.textContent = String(i + 1);
      const inp = document.createElement('input');
      inp.type = masked ? 'password' : 'text';
      inp.className = 'input bip39-word-input';
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.value = words[i] || '';
      inp.addEventListener('input', commit);
      inp.addEventListener('paste', (e) => {
        const txt = (e.clipboardData || window.clipboardData).getData('text');
        const parts = txt.trim().split(/\s+/).filter(Boolean);
        if (parts.length <= 1) return;
        e.preventDefault();
        const inputs = [...grid.querySelectorAll('.bip39-word-input')];
        parts.forEach((w, k) => { if (inputs[i + k]) inputs[i + k].value = w.toLowerCase(); });
        commit();
      });
      cell.appendChild(num);
      cell.appendChild(inp);
      grid.appendChild(cell);
    }
    commit();
    applyEntryModalTabOrder(); // word count changed, so the word inputs changed too. Rebuild tab order.
  };

  sel.addEventListener('change', () => {
    field.wordCount = parseInt(sel.value, 10);
    buildGrid();
  });

  buildGrid();
  applyMasked(!!field.encrypted);
  valueWrap.appendChild(wrap);

  return (on) => applyMasked(on);
}

export { renderBip39Editor };
