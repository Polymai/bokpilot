function table(headers, rows, message = 'Inga poster för urvalet.', footer = '') {
  if (!rows.length) return empty(message);
  return `<div class="table-wrap">${rows.length > 6 ? '<input type="search" aria-label="Sök i tabellen" placeholder="Sök i listan…" data-input="filter">' : ''}<div class="scroll" tabindex="0"><table><thead><tr>${headers.map((h, i) => `<th>${btn('sort', h, i, 'quiet')}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr ${i >= 25 ? 'hidden' : ''}>${r.map((c) => `<td>${c ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${footer}${rows.length > 25 ? row(btn('page', 'Föregående', -1), '<small>1 / ' + Math.ceil(rows.length / 25) + '</small>', btn('page', 'Nästa', 1)) : ''}</div>`;
}
function pageTable(el, delta = 0) {
  const box = el.closest('.table-wrap'),
    q = $('input[type=search]', box)?.value.toLowerCase() || '';
  let rows = $$('tbody tr', box).filter((r) => {
    r.hidden = true;
    return r.textContent.toLowerCase().includes(q);
  });
  const max = Math.max(1, Math.ceil(rows.length / 25)),
    page = delta ? Math.min(max, Math.max(1, +(box.dataset.page || 1) + delta)) : 1;
  box.dataset.page = page;
  if ($('small', box)) $('small', box).textContent = page + ' / ' + max;
  rows.slice((page - 1) * 25, page * 25).forEach((r) => (r.hidden = false));
}
inputs.filter = (el) => pageTable(el);
actions.page = (id, el) => pageTable(el, +id);
actions.sort = (id, el) => {
  let body = $('tbody', el.closest('table')),
    dir = el.dataset.dir === '1' ? -1 : 1;
  el.dataset.dir = dir;
  const val = (r) => r.cells[id].querySelector('[data-value]')?.dataset.value ?? r.cells[id].textContent;
  body.append(
    ...$$('tr', body).sort(
      (a, b) =>
        dir *
        (!isNaN(val(a)) && !isNaN(val(b))
          ? val(a) - val(b)
          : val(a).localeCompare(val(b), 'sv', { numeric: true })),
    ),
  );
  pageTable(el);
};
