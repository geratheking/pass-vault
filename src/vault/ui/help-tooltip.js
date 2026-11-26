/* Rendered into <body> (position: fixed) so they are never clipped by modal overflow. */

const TIP_MAX_WIDTH = 260;
let tipEl = null;

function ensureTip() {
  if (tipEl) return tipEl;
  tipEl = document.createElement('div');
  tipEl.className = 'help-tip';
  tipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tipEl);
  return tipEl;
}

function showTip(icon) {
  const tip = ensureTip();
  tip.textContent = icon.getAttribute('data-tooltip') || '';
  tip.style.maxWidth = Math.min(TIP_MAX_WIDTH, window.innerWidth - 16) + 'px';
  tip.classList.add('active');
  const r = icon.getBoundingClientRect();
  const tipW = tip.offsetWidth;
  let left = r.left + r.width / 2 - tipW / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - tipW - 8));
  tip.style.left = left + 'px';
  tip.style.top = (r.bottom + 8) + 'px';
}

function hideTip() {
  if (tipEl) tipEl.classList.remove('active');
}

function wireHelpTooltips() {
  document.addEventListener('pointerover', (e) => {
    const icon = e.target.closest('.help-icon');
    if (icon) showTip(icon);
  });
  document.addEventListener('pointerout', (e) => {
    const icon = e.target.closest('.help-icon');
    if (icon && !(e.relatedTarget && icon.contains(e.relatedTarget))) hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const icon = e.target.closest('.help-icon');
    if (icon) showTip(icon);
  });
  document.addEventListener('focusout', (e) => {
    const icon = e.target.closest('.help-icon');
    if (icon) hideTip();
  });
}

// Click popovers ([popover] opened by a popovertarget button): the browser handles open/close,
// we only place the popover under its button.
function wireHelpPopovers() {
  document.querySelectorAll('[popover]').forEach(pop => {
    const btn = document.querySelector(`[popovertarget="${pop.id}"]`);
    if (!btn) return;
    pop.addEventListener('toggle', (e) => {
      if (e.newState !== 'open') return;
      const r = btn.getBoundingClientRect();
      const left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8));
      pop.style.left = left + 'px';
      pop.style.top = (r.bottom + 8) + 'px';
    });
  });
}

export { wireHelpTooltips, wireHelpPopovers };
