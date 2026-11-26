import { STATE } from '../state.js';
import { FIELD_TYPES, FIELD_TYPE_KEYS, createField } from '../core/fields.js';
import { renderAllFields } from './field-row.js';

/* The "Add field" menu. It lives in <body> so the modal's overflow can't clip it,
   sits over the Add-field button, and closes on outside click. */

let pickerOutsideHandler = null;
let pickerRepositionHandler = null;

function positionPicker(picker, btn) {
  const r = btn.getBoundingClientRect();
  picker.style.position = 'fixed';
  picker.style.left = `${r.left}px`;
  picker.style.width = `${r.width}px`;
  const h = picker.offsetHeight;
  // Prefer opening upward over the button; fall back to downward if no room.
  picker.style.top = r.top >= h + 12 ? `${r.top - h - 6}px` : `${Math.max(8, r.bottom + 6)}px`;
}

function openFieldPicker() {
  const picker = document.getElementById('field-picker');
  const btn = document.querySelector('#entry-modal .add-field-btn');
  if (!picker || !btn) return;
  if (picker.dataset.open === '1') { closeFieldPicker(); return; }

  picker.innerHTML = '';
  FIELD_TYPE_KEYS.forEach(type => {
    const ft = FIELD_TYPES[type];
    const btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.className = 'btn btn-secondary btn-sm';
    btnEl.innerHTML = `<span>${ft.icon}</span> ${ft.label}`;
    btnEl.addEventListener('click', () => {
      STATE.currentFields.push(createField(type));
      closeFieldPicker();
      renderAllFields();
    });
    picker.appendChild(btnEl);
  });

  // Move to <body> so the modal's overflow can't clip it.
  document.body.appendChild(picker);
  picker.style.display = 'block';
  picker.dataset.open = '1';
  positionPicker(picker, btn);

  pickerRepositionHandler = () => positionPicker(picker, btn);
  window.addEventListener('resize', pickerRepositionHandler);
  window.addEventListener('scroll', pickerRepositionHandler, true);
  pickerOutsideHandler = (e) => {
    if (!picker.contains(e.target) && !btn.contains(e.target)) closeFieldPicker();
  };
  setTimeout(() => document.addEventListener('mousedown', pickerOutsideHandler), 0);
}

function closeFieldPicker() {
  const picker = document.getElementById('field-picker');
  if (!picker) return;
  picker.style.display = 'none';
  picker.dataset.open = '';
  if (pickerRepositionHandler) {
    window.removeEventListener('resize', pickerRepositionHandler);
    window.removeEventListener('scroll', pickerRepositionHandler, true);
    pickerRepositionHandler = null;
  }
  if (pickerOutsideHandler) {
    document.removeEventListener('mousedown', pickerOutsideHandler);
    pickerOutsideHandler = null;
  }
}

function isFieldPickerOpen() {
  return document.getElementById('field-picker')?.dataset.open === '1';
}

export { openFieldPicker, closeFieldPicker, isFieldPickerOpen };
