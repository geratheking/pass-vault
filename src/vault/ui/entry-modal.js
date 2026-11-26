import { STATE } from '../state.js';
import { escHtml } from '../../shared/utils.js';

function renderEntryTagChips() {
  const container = document.getElementById('tags-container');
  container.querySelectorAll('.tag').forEach(t => t.remove());
  const input = document.getElementById('tags-input');
  STATE.currentTags.forEach((tag, i) => {
    const el = document.createElement('span');
    el.className = 'tag';
    el.innerHTML = `${escHtml(tag)} <button type="button" data-action="tag-remove" data-index="${i}">×</button>`;
    container.insertBefore(el, input);
  });
}

function removeTag(i) {
  STATE.currentTags.splice(i, 1);
  renderEntryTagChips();
}

function handleTagInput(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    // Comma-separated input ("work, personal") adds every tag at once, so tags copied
    // from the view sidebar can be pasted + Enter into another entry.
    const parts = e.target.value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    for (const val of parts) if (!STATE.currentTags.includes(val)) STATE.currentTags.push(val);
    renderEntryTagChips();
    e.target.value = '';
  }
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (input.type === 'password') {
    input.type = 'text';
    btn.textContent = '🙈';
  } else {
    input.type = 'password';
    btn.textContent = '👁';
  }
}

function updateStrength() {
  const container = document.getElementById('dynamic-fields-container');
  if (!container) return;
  const rows = container.querySelectorAll('.field-row');
  let maxScore = 0;
  rows.forEach(row => {
    const fieldId = row.dataset.fieldId;
    const field = STATE.currentFields.find(f => f.id === fieldId);
    if (!field || field.type !== 'password') return;
    const pwInput = row.querySelector('.field-value-input');
    if (!pwInput) return;
    const pw = pwInput.value;
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (pw.length >= 16) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^a-zA-Z0-9]/.test(pw)) score++;
    if (score > maxScore) maxScore = score;
  });
  const bars = document.querySelectorAll('.strength-bar-dynamic');
  bars.forEach(bar => {
    const pct = Math.min(100, (maxScore / 6) * 100);
    bar.style.width = pct + '%';
    if (pct < 30) bar.style.background = 'var(--danger)';
    else if (pct < 60) bar.style.background = 'var(--warning)';
    else bar.style.background = 'var(--success)';
  });
}

export { renderEntryTagChips, removeTag, handleTagInput, togglePasswordVisibility, updateStrength };
