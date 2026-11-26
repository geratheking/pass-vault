// Shared event delegation: elements carry data-action / data-change / data-input / data-keydown,
// and this module wires the document listeners that dispatch to the caller's handler maps.
// Each app keeps its own maps; only the dispatch loop is shared.

function wire(map, attr, type) {
  document.addEventListener(type, (e) => {
    const el = e.target.closest(`[data-${attr}]`);
    if (!el) return;
    const fn = map[el.dataset[attr]];
    if (fn) fn(el, e);
  });
}

// Pass any subset of { CLICK, CHANGE, INPUT, KEYDOWN }. Each map is keyed by the value of the
// data-action / data-change / data-input / data-keydown attribute it handles.
export function delegate({ CLICK, CHANGE, INPUT, KEYDOWN }) {
  if (CLICK) wire(CLICK, 'action', 'click');
  if (CHANGE) wire(CHANGE, 'change', 'change');
  if (INPUT) wire(INPUT, 'input', 'input');
  if (KEYDOWN) wire(KEYDOWN, 'keydown', 'keydown');
}
