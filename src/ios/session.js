// Auto-lock: idle limit = the vault's own auto-logout setting (0 = never).
// Hidden for 60s (HIDDEN_LOCK_MS) locks on return; short app switches stay unlocked.
// iOS freezes background timers, so we re-check elapsed time on visibility change.

const HIDDEN_LOCK_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 5 * 1000;

let active = false;
let idleMs = 0;
let lastActivity = 0;
let hiddenAt = 0;
let timer = null;
let onLock = null;

function startAutoLock(timeoutSec, lockFn) {
  stopAutoLock();
  active = true;
  onLock = lockFn;
  idleMs = timeoutSec > 0 ? timeoutSec * 1000 : 0;
  lastActivity = Date.now();
  hiddenAt = document.hidden ? Date.now() : 0;
  timer = setInterval(checkIdle, CHECK_INTERVAL_MS);
}

function stopAutoLock() {
  active = false;
  if (timer) clearInterval(timer);
  timer = null;
}

function lockNow() {
  const fn = onLock;
  stopAutoLock();
  if (fn) fn();
}

function checkIdle() {
  if (!active) return;
  if (idleMs && Date.now() - lastActivity >= idleMs) lockNow();
}

function touch() {
  if (active) lastActivity = Date.now();
}

function onVisibilityChange() {
  if (!active) return;
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  const hiddenFor = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (hiddenFor >= HIDDEN_LOCK_MS) { lockNow(); return; }
  checkIdle();
}

function wireAutoLock() {
  ['keydown', 'mousedown', 'touchstart', 'scroll'].forEach(evt =>
    document.addEventListener(evt, touch, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', onVisibilityChange);
}

export { startAutoLock, stopAutoLock, wireAutoLock, HIDDEN_LOCK_MS };
