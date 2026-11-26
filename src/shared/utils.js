function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// escHtml leaves double quotes intact, which would break out of a quoted attribute.
// escAttr also encodes them as &quot;.
function escAttr(str) {
  return escHtml(str).replace(/"/g, '&quot;');
}

// opts.link = { label, href, download } adds a retry link; opts.duration overrides the 3s display.
function toast(msg, type = 'info', opts = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  el.innerHTML = `<span>${icons[type] || ''}</span> <span class="toast-msg">${escHtml(msg)}</span>`;
  if (opts.link) {
    const a = document.createElement('a');
    a.className = 'toast-link';
    a.href = opts.link.href;
    if (opts.link.download) a.download = opts.link.download;
    a.textContent = opts.link.label;
    el.appendChild(a);
  }
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.3s';
    setTimeout(() => el.remove(), 300);
  }, opts.duration || 3000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied', 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy') === true; } catch { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? 'Copied' : 'Copy failed - select and copy manually', ok ? 'success' : 'error');
  }
}

const DOWNLOAD_LINK_TTL_MS = 60 * 1000;
const DOWNLOAD_TOAST_MS = 10 * 1000;

// Download `blob` as `name`, with a "Didn't start? Download again" retry link: browsers can
// block programmatic downloads (Firefox/Safari drop them). The object URL is revoked only after
// a delay, because revoking right after click() cancels the download.
function downloadBlob(name, blob, message = `Downloaded ${name}`, type = 'success') {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  toast(message, type, {
    duration: DOWNLOAD_TOAST_MS,
    link: { label: 'Didn’t start? Download again', href: url, download: name },
  });
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_LINK_TTL_MS);
}

// One fixed format everywhere: dd/mm/yyyy (+ hh:mm when a time is present). Built by hand, not
// toLocale*(), so it can't change by locale. Search matches exactly what is shown.
const pad2 = n => String(n).padStart(2, '0');

function formatDate(d) {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatDateTime(d) {
  return `${formatDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateFieldValue(value) {
  const d = parseDateValue(value);
  if (!d) return String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value).trim()) ? formatDate(d) : formatDateTime(d);
}

// Parse as LOCAL time: new Date('YYYY-MM-DD') is UTC midnight, which is off by the UTC offset
// in negative zones.
function parseDateValue(str) {
  if (!str) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(String(str).trim());
  if (m) {
    const [, y, mo, d, h, mi] = m;
    return new Date(+y, +mo - 1, +d, +(h || 0), +(mi || 0));
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function plural(n, singular, pluralForm = singular + 's') {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

export { plural, escHtml, escAttr, toast, copyText, downloadBlob, formatDate, formatDateTime, formatDateFieldValue, parseDateValue };
