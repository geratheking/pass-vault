const fmt = n => n.toLocaleString('en-US');

// Shows "len/max"; red once over the limit.
export function setCharCounter(el, len, max) {
  el.textContent = `${fmt(len)}/${fmt(max)}`;
  el.classList.toggle('over', len > max);
}
