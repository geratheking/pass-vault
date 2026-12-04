import { createEyeToggle, warnOnMultilinePaste } from './shared.js';

/* Table editor: grid of rows and columns with per-cell masking. The 👁 eye sits in the row head. */

function renderTableEditor(field, ctx) {
  const { valueWrap, row, api } = ctx;
  if (!Array.isArray(field.columns) || !field.columns.length) field.columns = ['Column 1', 'Column 2'];
  if (!Array.isArray(field.rows) || !field.rows.length) field.rows = [field.columns.map(() => '')];

  const wrap = document.createElement('div');
  wrap.className = 'tbl';

  let masked = !!field.encrypted;
  const applyMasked = () => {
    wrap.querySelectorAll('.tbl-cell-input').forEach(i => { i.type = masked ? 'password' : 'text'; });
  };

  const render = () => {
    wrap.innerHTML = '';
    const gtc = `repeat(${field.columns.length}, minmax(0, 1fr)) 34px`;

    const head = document.createElement('div');
    head.className = 'tbl-head';
    head.style.gridTemplateColumns = gtc;
    field.columns.forEach((col, ci) => {
      const hcell = document.createElement('div');
      hcell.className = 'tbl-hcell';
      const inp = document.createElement('input');
      inp.className = 'input input--borderless tbl-col-input';
      inp.value = col;
      inp.placeholder = `Column ${ci + 1}`;
      inp.addEventListener('input', (e) => { field.columns[ci] = e.target.value; });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'tbl-x';
      rm.textContent = '✕';
      rm.title = 'Remove column';
      rm.addEventListener('click', () => {
        if (field.columns.length <= 1) return;
        field.columns.splice(ci, 1);
        field.rows.forEach(r => r.splice(ci, 1));
        render();
      });
      hcell.appendChild(inp);
      hcell.appendChild(rm);
      head.appendChild(hcell);
    });
    const addCol = document.createElement('button');
    addCol.type = 'button';
    addCol.className = 'tbl-addcol';
    addCol.textContent = '＋';
    addCol.title = 'Add column';
    addCol.addEventListener('click', () => {
      field.columns.push('');
      field.rows.forEach(r => r.push(''));
      render();
    });
    head.appendChild(addCol);
    wrap.appendChild(head);

    field.rows.forEach((row_, ri) => {
      const tr = document.createElement('div');
      tr.className = 'tbl-row';
      tr.style.gridTemplateColumns = gtc;
      field.columns.forEach((_, ci) => {
        const cell = document.createElement('input');
        cell.className = 'input input--borderless tbl-cell-input';
        cell.value = row_[ci] || '';
        cell.addEventListener('input', (e) => { field.rows[ri][ci] = e.target.value; api.onValueChange(); });
        warnOnMultilinePaste(cell);
        tr.appendChild(cell);
      });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'tbl-x';
      rm.textContent = '✕';
      rm.title = 'Remove row';
      rm.addEventListener('click', () => {
        if (field.rows.length <= 1) return;
        field.rows.splice(ri, 1);
        render();
      });
      tr.appendChild(rm);
      wrap.appendChild(tr);
    });

    const addRow = document.createElement('button');
    addRow.type = 'button';
    addRow.className = 'tbl-addrow';
    addRow.textContent = '＋ Add row';
    addRow.addEventListener('click', () => {
      field.rows.push(field.columns.map(() => ''));
      render();
    });
    wrap.appendChild(addRow);
    applyMasked();
  };

  render();
  valueWrap.appendChild(wrap);

  const tableApi = {
    setMasked: (on) => { masked = !!on; applyMasked(); },
    getMasked: () => masked,
  };

  // Use the toggle's setMasked so the icon and hide-when-unmasked stay in sync.
  const { btn, setMasked } = createEyeToggle({
    className: 'btn-icon field-eye-btn',
    title: 'Show / hide values',
    getMasked: () => tableApi.getMasked(),
    setMasked: (on) => { tableApi.setMasked(on); },
    hideWhenUnmasked: true,
    tabIndex: 0,
  });
  const delBtn = row.querySelector('.field-del-btn');
  if (delBtn) delBtn.insertAdjacentElement('beforebegin', btn);

  setMasked(!!field.encrypted);
  return setMasked;
}

export { renderTableEditor };
