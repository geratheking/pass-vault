import { escAttr, escHtml } from '../../shared/utils.js';

// Promise-based confirm. Cancel / Esc / lock resolve false; the first (safe) choice gets focus.
let pending = null;
let values = [];

function askChoice(message, { title = 'Are you sure?', choices }) {
  if (pending) settleConfirm(false);
  values = choices.map(c => c.value);
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  document.getElementById('confirm-footer').innerHTML = choices.map((c, i) =>
    `<button${c.id ? ` id="${escAttr(c.id)}"` : ''} data-action="confirm-choice" data-index="${i}" ` +
    `class="btn ${c.danger ? 'btn-danger' : 'btn-secondary'}">${escHtml(c.label)}</button>`).join('');
  document.getElementById('confirm-modal').classList.add('active');
  setTimeout(() => document.querySelector('#confirm-footer .btn')?.focus(), 50);
  return new Promise(resolve => { pending = resolve; });
}

function askConfirm(message, { title, confirmLabel = 'Confirm' } = {}) {
  return askChoice(message, {
    title,
    choices: [
      { id: 'confirm-cancel-btn', label: 'Cancel', value: false },
      { id: 'confirm-ok-btn', label: confirmLabel, value: true, danger: true },
    ],
  });
}

function settleChoice(index) {
  settleConfirm(values[index] ?? false);
}

function settleConfirm(result) {
  document.getElementById('confirm-modal')?.classList.remove('active');
  const resolve = pending;
  pending = null;
  if (resolve) resolve(result);
}

export { askChoice, askConfirm, settleChoice, settleConfirm };
