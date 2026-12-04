import { toast } from '../../../shared/utils.js';
import { createEyeToggle } from './shared.js';

/* Date editor: native date input + optional "Include time" (HH:MM, digits only,
   colon auto-inserted). Masking blurs the inputs, with an eye toggle. */

function renderDateEditor(field, ctx) {
  const { valueWrap, api } = ctx;
  // Stored shape: "YYYY-MM-DD", or "YYYY-MM-DDTHH:mm" when withTime.
  if (field.withTime && field.timeValue) {
    const d = String(field.value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(field.value || ''))) field.value = `${d}T${field.timeValue}`;
  }
  delete field.timeValue;
  const dateWrap = document.createElement('div');
  dateWrap.className = 'date-field-wrap';

  // Masking blurs the inputs with an eye toggle. Date inputs can't switch to
  // type=password, so we blur instead.
  let dateMasked = false;
  const { btn: dateEye, setMasked: setDateMasked } = createEyeToggle({
    className: 'toggle-vis',
    title: 'Show / hide value',
    getMasked: () => dateMasked,
    setMasked: (on) => {
      dateMasked = on;
      dateWrap.querySelectorAll('.field-value-input').forEach(i => i.classList.toggle('field-masked-blur', on));
    },
    hideWhenUnmasked: true,
  });
  const datePart = () => String(field.value || '').slice(0, 10);
  const timePart = () => {
    const m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(String(field.value || ''));
    return m ? m[1] : '';
  };

  // lastValidTime = the committed HH:MM. It survives a cleared date so it
  // re-attaches when a date is picked again. A time without a date is never stored.
  const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  let lastValidTime = '';
  let timeInput = null;

  const formatTimeDigits = (raw) => {
    const d = String(raw).replace(/\D/g, '').slice(0, 4);
    return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
  };

  // field.value holds "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm". The date always comes
  // from the input, so a stale field.value can't leak in.
  const commitDate = () => {
    const d = dateInput.value; // empty string when cleared or invalid
    field.value = d ? ((field.withTime && lastValidTime) ? `${d}T${lastValidTime}` : d) : '';
    api.onValueChange();
  };

  const commitTime = () => {
    if (!timeInput) return;
    const v = timeInput.value.trim();
    if (v === '') { lastValidTime = ''; field.value = datePart() || ''; api.onValueChange(); return; }
    if (!TIME_RE.test(v)) {
      timeInput.value = lastValidTime;
      toast('Use HH:MM (00:00-23:59)', 'error');
      return;
    }
    lastValidTime = v;
    const d = datePart(); // the current date, already committed on change
    field.value = d ? `${d}T${v}` : ''; // no date yet: the time waits in lastValidTime until one is picked
    api.onValueChange();
  };

  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.className = 'input field-value-input';
  dateInput.value = /^\d{4}-\d{2}-\d{2}/.test(String(field.value || '')) ? datePart() : '';
  dateInput.addEventListener('input', commitDate);
  dateInput.addEventListener('change', commitDate);
  const datePwWrap = document.createElement('div');
  datePwWrap.className = 'password-field';
  datePwWrap.appendChild(dateInput);
  datePwWrap.appendChild(dateEye);
  dateWrap.appendChild(datePwWrap);

  // Order: date input, then the time input, then the "Include time" checkbox.
  const timeCheck = document.createElement('label');
  timeCheck.className = 'field-time-check';
  timeCheck.innerHTML = `<input type="checkbox" ${field.withTime ? 'checked' : ''}> Include time`;
  dateWrap.appendChild(timeCheck);

  // HH:MM text input. The user types digits only; the colon is inserted after
  // the second digit. Out-of-range values are rejected on commit and reverted
  // to the last valid one.
  const showTimeInput = () => {
    if (timeInput) { timeInput.remove(); timeInput = null; }
    if (!field.withTime) return;
    timeInput = document.createElement('input');
    timeInput.type = 'text';
    timeInput.inputMode = 'numeric';
    timeInput.className = 'input field-value-input field-time-input';
    timeInput.placeholder = 'HH:MM';
    timeInput.maxLength = 5; // "HH:MM" = 4 digits + the colon
    timeInput.spellcheck = false;
    timeInput.classList.toggle('field-masked-blur', dateMasked);
    lastValidTime = timePart();
    timeInput.value = lastValidTime;
    timeInput.addEventListener('input', () => {
      const selStart = timeInput.selectionStart ?? timeInput.value.length;
      const curLen = timeInput.value.length;
      const formatted = formatTimeDigits(timeInput.value);
      if (formatted !== timeInput.value) {
        // Keep the caret in place, shifted by the added/removed colon.
        const caret = Math.max(0, Math.min(formatted.length, selStart + (formatted.length - curLen)));
        timeInput.value = formatted;
        try { timeInput.setSelectionRange(caret, caret); } catch {}
      }
      // Commit as soon as the value is a valid HH:MM. No need to wait for blur.
      if (TIME_RE.test(formatted)) commitTime();
    });
    // The colon is fixed: backspacing onto it deletes the digit before it instead.
    timeInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Backspace' || timeInput.selectionStart !== timeInput.selectionEnd) return;
      const s = timeInput.selectionStart;
      if (s > 0 && timeInput.value[s - 1] === ':') {
        e.preventDefault();
        const v = formatTimeDigits(timeInput.value.slice(0, s - 2) + timeInput.value.slice(s));
        timeInput.value = v;
        const caret = Math.max(0, Math.min(v.length, s - 1));
        try { timeInput.setSelectionRange(caret, caret); } catch {}
      }
    });
    timeInput.addEventListener('change', commitTime);
    timeInput.addEventListener('blur', commitTime);
    dateWrap.insertBefore(timeInput, timeCheck);
  };
  timeCheck.querySelector('input').addEventListener('change', (e) => {
    field.withTime = e.target.checked;
    if (!e.target.checked) {
      const d = datePart();
      if (d && String(field.value || '') !== d) field.value = d;
    }
    showTimeInput();
    api.onValueChange(); // ticking "Include time" makes the time required, so refresh the Save state
  });
  showTimeInput();
  valueWrap.appendChild(dateWrap);
  setDateMasked(!!field.encrypted);
  return setDateMasked;
}

export { renderDateEditor };
