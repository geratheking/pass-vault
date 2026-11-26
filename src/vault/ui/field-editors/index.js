/* One editor per field type. To add a type: add metadata in core/fields.js,
   add one file here, and register it in FIELD_EDITORS below.

   Each editor is render(field, ctx) and returns setMasked(on) or null.
     ctx.valueWrap - the row's value container; append your DOM here
     ctx.row - the .field-row element (for head-level controls, e.g. the table eye)
     ctx.api.onValueChange() - refresh the Save button state after a change
   setMasked(on) drives the "Encrypted" checkbox and the initial mask.
   Return null if the type has no live masking (password). */

import { renderScalarEditor } from './scalar.js';
import { renderMultilineEditor } from './multiline.js';
import { renderPasswordEditor } from './password.js';
import { renderNumericEditor } from './numeric.js';
import { renderDateEditor } from './date.js';
import { renderTableEditor } from './table.js';
import { renderBip39Editor } from './bip39.js';

const FIELD_EDITORS = {
  text: renderScalarEditor,
  url: renderScalarEditor,
  email: renderScalarEditor,
  multiline: renderMultilineEditor,
  password: renderPasswordEditor,
  numeric: renderNumericEditor,
  date: renderDateEditor,
  table: renderTableEditor,
  bip39: renderBip39Editor,
};

function renderFieldValue(field, ctx) {
  const editor = FIELD_EDITORS[field.type] || renderScalarEditor;
  return editor(field, ctx);
}

export { FIELD_EDITORS, renderFieldValue };
