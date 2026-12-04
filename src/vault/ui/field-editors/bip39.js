import { createEyeToggle } from './shared.js';
import { applyEntryModalTabOrder } from '../tab-order.js';
import { toast, plural } from '../../../shared/utils.js';
import { askConfirm } from '../../dialogs/confirm.js';

/* BIP-39 editor: word-count selector + one input per word.
   Never drops a word silently: pastes that don't fit are refused, shrinking over filled words asks. */

const VALID_COUNTS = [12, 15, 18, 21, 24];

// Pasted phrase -> words. Drops list numbers ("1. abandon", "2) ability").
function phraseWords(text) {
  return String(text || '').trim().split(/\s+/)
    .map(w => w.replace(/^\d+[.):]/, ''))
    .filter(w => w && !/^\d+$/.test(w));
}

function renderBip39Editor(field, ctx) {
  const { valueWrap, api } = ctx;
  const stored = String(field.value || '').trim().split(/\s+/).filter(Boolean);
  // A stored phrase of valid length decides the size; wordCount is only a hint.
  if (VALID_COUNTS.includes(stored.length)) field.wordCount = stored.length;
  else if (!VALID_COUNTS.includes(field.wordCount)) field.wordCount = 12;
  // One slot per word ('' = empty). Source of truth while editing, so words never shift.
  let slots = Array.from({ length: field.wordCount }, (_, k) => stored[k] || '');

  const wrap = document.createElement('div');
  wrap.className = 'bip39-wrap';

  const controls = document.createElement('div');
  controls.className = 'bip39-controls';
  const lbl = document.createElement('span');
  lbl.className = 'bip39-controls-label';
  lbl.textContent = 'Words:';
  const sel = document.createElement('select');
  sel.className = 'select';
  VALID_COUNTS.forEach(n => {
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

  const updateStatus = () => {
    const filled = slots.filter(w => w.trim()).length;
    status.textContent = `${filled}/${field.wordCount}`;
    status.style.color = filled === field.wordCount ? 'var(--success)' : 'var(--text3)';
  };

  // Empty slots are skipped, so a phrase with a gap fails validation on Save.
  const commit = () => {
    field.value = slots.map(w => w.trim().toLowerCase()).filter(Boolean).join(' ');
    updateStatus();
    api.onValueChange();
  };

  const filledFrom = (n) => slots.slice(n).filter(w => w.trim()).length;

  const resize = (count) => {
    field.wordCount = count;
    slots = Array.from({ length: count }, (_, k) => slots[k] || '');
    sel.value = String(count);
    buildGrid();
  };

  const onPaste = async (e, i) => {
    const words = phraseWords((e.clipboardData || window.clipboardData).getData('text'));
    if (words.length <= 1) return; // one word: the normal paste
    e.preventDefault();
    const n = words.length;
    let count = field.wordCount;
    if (i === 0 && VALID_COUNTS.includes(n) && n !== count) {
      // A whole phrase pasted into word 1 replaces the phrase: size the grid to it.
      const cut = filledFrom(n);
      if (n < count && cut > 0) {
        const ok = await askConfirm(
          `The pasted phrase has ${n} words. Switching to ${n} words removes the ${plural(cut, 'filled word')} after word ${n}.`,
          { title: 'Replace the phrase?', confirmLabel: `Use ${n} words` });
        if (!ok) return;
      }
      count = n;
    }
    if (i + n > count) {
      toast(`Nothing was pasted: the text has ${n} words, but only ${count - i} fit from word ${i + 1}. ` +
        'A BIP-39 phrase has 12, 15, 18, 21 or 24 words - paste the whole phrase into word 1. ' +
        'Keep other seed formats (e.g. 25-word Monero) in a Multi-line field.', 'error', { duration: 10000 });
      return;
    }
    if (count !== field.wordCount) resize(count);
    words.forEach((w, k) => { slots[i + k] = w.toLowerCase(); });
    const inputs = grid.querySelectorAll('.bip39-word-input');
    words.forEach((_, k) => { inputs[i + k].value = slots[i + k]; });
    commit();
  };

  const buildGrid = () => {
    grid.innerHTML = '';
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
      inp.value = slots[i] || '';
      inp.addEventListener('input', () => { slots[i] = inp.value; commit(); });
      inp.addEventListener('paste', (e) => onPaste(e, i));
      cell.appendChild(num);
      cell.appendChild(inp);
      grid.appendChild(cell);
    }
    updateStatus();
    applyEntryModalTabOrder(); // word count changed, so the word inputs changed too. Rebuild tab order.
  };

  // One keystroke can change the select ("1" -> 12), so shrinking over filled words asks first.
  sel.addEventListener('change', async () => {
    const next = parseInt(sel.value, 10);
    const prev = field.wordCount;
    if (next === prev) return;
    const cut = filledFrom(next);
    if (next < prev && cut > 0) {
      const ok = await askConfirm(
        `Switching to ${next} words removes ${plural(cut, 'filled word')} (words ${next + 1}-${prev}).`,
        { title: 'Remove filled words?', confirmLabel: `Switch to ${next} words` });
      if (!ok) { sel.value = String(prev); return; }
    }
    resize(next);
    commit();
  });

  // No commit here: just opening an entry must never rewrite its stored phrase.
  buildGrid();
  applyMasked(!!field.encrypted);
  valueWrap.appendChild(wrap);

  return (on) => applyMasked(on);
}

export { renderBip39Editor, phraseWords };
