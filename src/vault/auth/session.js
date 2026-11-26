import { STATE, getSessionTimer, setSessionTimer } from '../state.js';
import { toast } from '../../shared/utils.js';

function startSessionTimer() {
  if (getSessionTimer()) clearInterval(getSessionTimer());
  if (!STATE.settings.timeout) {
    const fill = document.getElementById('session-fill');
    if (fill) fill.style.width = '100%';
    return;
  }
  STATE.sessionExpiry = Date.now() + STATE.settings.timeout * 1000;
  updateSessionBar();
  const timer = setInterval(() => {
    const remaining = STATE.sessionExpiry - Date.now();
    if (remaining <= 0) {
      clearInterval(timer);
      setSessionTimer(null);
      toast('Session expired', 'info');
      // Fired as an event to avoid an import cycle with auth.js; main.js listens and logs out.
      window.dispatchEvent(new CustomEvent('vault-session-expired'));
    } else {
      updateSessionBar();
    }
  }, 1000);
  setSessionTimer(timer);
}

function updateSessionBar() {
  const remaining = STATE.sessionExpiry - Date.now();
  const total = STATE.settings.timeout * 1000;
  const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 100;
  const fill = document.getElementById('session-fill');
  if (fill) fill.style.width = pct + '%';
}

function touchSession() {
  if (STATE.settings.timeout && STATE.keyMaterial) {
    STATE.sessionExpiry = Date.now() + STATE.settings.timeout * 1000;
    updateSessionBar();
  }
}

export { startSessionTimer, touchSession };
