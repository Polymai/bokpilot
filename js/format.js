const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (n, c = 'SEK') =>
  new Intl.NumberFormat('sv-SE', { style: 'currency', currency: c }).format(n / 100);
function ore(s) {
  let v = String(s ?? '')
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(v)) throw Error('Ange ett belopp med högst två decimaler.');
  return Math.round(Number(v) * 100);
}
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' }),
  plusDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10),
  months = Array.from({ length: 12 }, (_, i) =>
    new Date(2026, i, 1).toLocaleDateString('sv-SE', { month: 'long' }),
  );
const icon = (n) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[n] || ''}</svg>`;
const wordmark = '<span class="brand-wordmark">Bok<span>pilot</span></span>';
const btn = (a, t, id = '', cls = '', ic = '') =>
  `<button type="button" class="${cls}" data-do="${a}" data-id="${esc(id)}">${ic ? icon(ic) : ''}${esc(t)}</button>`;
const link = (path, t, ic = '', cls = '') =>
  `<a href="#${esc(path)}" class="${cls}">${ic ? icon(ic) : ''}${esc(t)}</a>`;
function field(key, label, value = '', type = 'text', extra = 'required') {
  if (type !== 'file') return `<label>${esc(label)}<input name="${key}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const camera = extra.includes('capture'), multiple = extra.includes('multiple');
  const action = camera ? 'Ta bild' : multiple ? 'Välj filer' : 'Välj fil';
  const emptyLabel = camera ? 'Ingen bild vald' : multiple ? 'Inga filer valda' : 'Ingen fil vald';
  return `<div class="file-field">
    <span>${esc(label === action ? 'PDF eller bild' : label)}</span>
    <div class="file-line">
      <label class="file-trigger">${icon(camera ? 'Camera' : 'Upload')}${action}
        <input type="file" name="${key}" aria-label="${esc(label)}" ${extra}>
      </label>
      <span class="file-name" data-empty="${emptyLabel}" aria-live="polite">${emptyLabel}</span>
    </div>
  </div>`;
}
function showFileName(input) {
  const name = input.closest('.file-line')?.querySelector('.file-name');
  if (!name) return;
  const files = Array.from(input.files, f => f.name);
  name.textContent = files.length > 1 ? files.length + ' filer valda' : files[0] || name.dataset.empty;
  name.title = files.join(' · ');
  name.classList.toggle('selected', files.length > 0);
}
const amount = (key, label, n = '', extra = 'required min="0"') =>
  field(key, label, n, 'number', 'step=".01" ' + extra);
const options = (list, v) =>
  list
    .map((z) => {
      let [k, t] = Array.isArray(z) ? z : [z, z];
      return `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
    })
    .join('');
const select = (key, label, list, v, extra = 'required') =>
  `<label>${esc(label)}<select name="${key}" ${extra}>${options(list, v)}</select></label>`;
const accountOptions = () =>
    data('accounts')
      .map((a) => [a.code, a.code + ' · ' + a.name])
      .sort(),
  vatOptions = [25, 12, 6, 0].map((v) => [v, v + ' %']);
const submit = (t, ic = '') =>
  `<button class="primary" type="submit">${esc(t)}${ic ? icon(ic) : ''}</button>`;
const formBox = (name, body, save, id = '') =>
  `<form data-form="${name}" data-id="${esc(id)}" class="stack">${body}${save ? submit(save) : ''}</form>`;
const panel = (title, body, action = '') =>
  `<section class="panel"><div class="row spread"><h2>${esc(title)}</h2>${action}</div>${body}</section>`;
const empty = (t) => `<p class="empty">${esc(t)}</p>`;
const badge = (t) =>
  `<span class="badge ${['Förfallen', 'Avvikelse', 'Saknas'].includes(t) ? 'warn' : ''}">${esc(t)}</span>`;
const grid = (...s) => '<div class="grid">' + s.join('') + '</div>',
  row = (...s) => '<div class="row">' + s.join('') + '</div>';
const numberCell = (n) => `<span class="money" data-value="${Number(n)}">${money(n)}</span>`;
