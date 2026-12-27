const invoiceMarks = {
  carbmind: new URL('../../assets/carbmind.png', document.currentScript.src).href,
  polymai: new URL('../../assets/polymai-mark.svg', document.currentScript.src).href,
};
function invoiceLine(x = {}) {
  return `<fieldset class="line">${row(
    select(
      'product',
      'Artikel',
      [
        ['', 'Fritext'],
        ...data('products')
          .filter((p) => !p.archived)
          .map((p) => [p.id, p.name]),
      ],
      '',
      'data-change="product"',
    ),
    btn('remove', 'Ta bort', '', 'quiet', 'Trash2'),
  )}${field('name', 'Beskrivning', x.name)}${grid(field('qty', 'Antal', x.qty ?? 1, 'number', 'required min=".001" step=".001"'), field('unit', 'Enhet', x.unit || 'st'), amount('price', 'À-pris', (x.price ?? 0) / 100), amount('discount', 'Rabatt %', x.discount || 0, 'min="0" max="100" required'), select('vat', 'Moms', vatOptions, x.vat))}</fieldset>`;
}
function invoicePaper(i) {
  const s = i.seller,
    c = i.customer,
    credit = i.kind === 'credit',
    quote = i.kind === 'quote',
    sign = credit ? -1 : 1,
    title = credit ? 'Kreditfaktura' : quote ? 'Offert' : 'Faktura';
  const branded =
    /^carb\s*mind\s*(ab)?$/i.test(s.name?.trim()) && String(s.org).replace(/\D/g, '') === '5594946203';
  const logo = s.logo ? (s.logo === company().logo ? S.logo : '') : branded ? invoiceMarks.carbmind : '';
  const texture = Array.from({ length: 77 }, (_, j) => {
    const k = j % 11,
      r = Math.floor(j / 11),
      n = (7 * k + 3 * r + Math.floor((k * r) / 3)) % 13,
      side = [3, 6, 9, 10, 10, 8, 7, 5, 4, 3, 2][k];
    return n <= 2
      ? ''
      : `<rect x="${k * 10 + (10 - side) / 2}" y="${r * 10 + (10 - side) / 2}" width="${side}" height="${side}" fill="${n === 8 ? '#1fa68f' : n > 9 ? '#9edecf' : '#e6f5f0'}"/>`;
  }).join('');
  const pair = (k, v) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  const sum = (rows, key) => money(sign * total(rows, (l) => l[key]));
  return `<article class="paper bill-sheet">
    <div class="bill-head">
      <div>${logo ? `<img src="${esc(logo)}" alt=""><b>${esc(s.name)}</b>` : '<strong>' + esc(s.name) + '</strong>'}</div>
      <svg class="bill-texture" aria-hidden="true" viewBox="0 0 110 70">${texture}</svg>
      <div><h2>${title}</h2><b>${i.number ? 'Nr ' + esc(i.number) : 'UTKAST'}</b></div>
    </div>
    <div class="bill-parties">
      <div><small>Mottagare</small><strong>${esc(c?.name || 'Välj kund')}</strong>${esc(c?.address)}${c?.org ? '<br>Org.nr ' + esc(c.org) : ''}</div>
      <div class="bill-pairs">${pair(quote ? 'Offertdatum' : 'Fakturadatum', i.day)}${pair('Leveransdatum', i.service_day || i.day)}${pair(quote ? 'Giltig till' : 'Förfallodatum', i.due)}</div>
    </div>
    <table class="bill-items">
      <thead><tr>${['Beskrivning', 'Antal', 'À-pris', 'Rabatt', 'Moms', 'Belopp'].map((t) => '<th>' + t + '</th>').join('')}</tr></thead>
      <tbody>${i.lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.qty + ' ' + l.unit)}</td><td>${money(l.price)}</td><td>${esc(l.discount)} %</td><td>${esc(l.vat)} %</td><td>${money(sign * l.net)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="bill-summary">
      <small>Sammanställning</small>
      <div class="bill-pairs">
        ${pair('Exkl. moms', sum(i.lines, 'net'))}
        ${[25, 12, 6, 0]
          .map((v) => {
            const rows = i.lines.filter((l) => +l.vat === v);
            return rows.length ? pair('Moms ' + v + ' % på ' + sum(rows, 'net'), sum(rows, 'tax')) : '';
          })
          .join('')}
        ${pair('Totalt inkl. moms', money(sign * i.total))}
      </div>
    </div>
    ${i.memo ? '<div class="bill-memo"><small>Villkor och meddelande</small>' + esc(i.memo) + '</div>' : ''}
    <div class="bill-pay">
      <div><small>Betalning till</small><strong>${esc(s.pay_to || '–')}</strong><small>Referens</small><b>${esc(i.number || 'Tilldelas vid utfärdande')}</b></div>
      <div><small>${credit ? 'Krediteras' : quote ? 'Offertbelopp' : i.number ? 'Att betala' : 'Utkast · ej för betalning'}</small><strong>${money(sign * i.total)}</strong><b>${quote ? 'Giltig till' : credit ? 'Datum' : 'Förfallodatum'} ${esc(i.due)}</b></div>
    </div>
    <div class="bill-foot"><div><b>${esc(s.name)}</b><br>${esc(s.address)}</div><div>Org.nr ${esc(s.org)}<br>Momsnr ${esc(s.vat_id)}</div>${branded ? '<b class="bill-brand"><img src="'+esc(invoiceMarks.polymai)+'" alt="">Polymai</b>' : ''}</div>
  </article>`;
}
views.editor = () => {
  const i = S.form || findRow('invoices', S.param) || {};
  if (i.status && i.status !== 'draft') return invoiceDetail(i);
  const customers = data('contacts').filter((x) => x.kind === 'customer' && !x.archived);
  if (!customers.length)
    return panel(
      'Lägg till en kund först',
      link('registers/customer', 'Till kundregistret', 'ArrowRight', 'button primary'),
    );
  const body =
    grid(
      select(
        'kind',
        'Dokument',
        [
          ['invoice', 'Faktura'],
          ['quote', 'Offert'],
        ],
        i.kind,
      ),
      select(
        'customer_id',
        'Kund',
        [['', 'Välj kund'], ...customers.map((c) => [c.id, c.name])],
        i.customer_id,
        'required data-change="customer"',
      ),
      field('day', 'Datum', i.day || today(), 'date'),
      field('due', 'Förfaller', i.due || plusDays(today(), 30), 'date'),
      field('service_day', 'Leveransdatum om annat datum', i.service_day, 'date', ''),
    ) +
    '<div class="lines">' +
    (i.lines || [{}]).map(invoiceLine).join('') +
    '</div>' +
    btn('addLine', 'Lägg till rad', '', '', 'Plus') +
    field('memo', 'Villkor och eventuell grund för momsfrihet', i.memo, 'text', '') +
    row(
      submit('Spara utkast'),
      btn('previewInvoice', 'Förhandsgranska PDF', '', '', 'Eye'),
      book() ? '<button type="submit" value="issue">Granska och utfärda</button>' : '',
    );
  return grid(
    panel(
      'Uppgifter',
      formBox('editor', body, null, i.id).replace('<form ', '<form data-revision="' + esc(i.revision) + '" '),
    ),
    `<div id="preview">${invoicePaper({ seller: company(), kind: 'invoice', day: today(), due: plusDays(today(), 30), lines: [], total: 0, ...i })}</div>`,
  );
};
function readInvoice(f) {
  const { kind, customer_id, day, due, memo, service_day } = Object.fromEntries(new FormData(f)),
    lines = $$('.line', f).map((el) => {
      const x = Object.fromEntries($$('input,select', el).map((y) => [y.name, y.value]));
      return lineTotal({ ...x, price: ore(x.price || 0), vat: +x.vat });
    });
  const bases = new Map();
  for (let x of lines) {
    let prior = bases.get(x.vat) || 0;
    x.tax = Math.round(((prior + x.net) * x.vat) / 100) - Math.round((prior * x.vat) / 100);
    bases.set(x.vat, prior + x.net);
  }
  return {
    service_day,
    id: f.dataset.id || null,
    revision: f.dataset.revision || null,
    kind,
    customer_id,
    day,
    due,
    memo,
    lines,
    total: total(lines, (l) => l.net + l.tax),
  };
}
inputs.editor = () => {
  let x = readInvoice($('[data-form=editor]'));
  $('#preview').innerHTML = invoicePaper({
    ...x,
    customer: findRow('contacts', x.customer_id),
    seller: company(),
  });
};
changes.customer = (el) => {
  el.form.elements.due.value = plusDays(
    el.form.elements.day.value,
    findRow('contacts', el.value)?.terms || 30,
  );
  inputs.editor();
};
changes.product = (el) => {
  let p = findRow('products', el.value);
  if (!p) return;
  for (let key of ['price', 'vat', 'name', 'unit'])
    $('[name=' + key + ']', el.closest('fieldset')).value = key === 'price' ? p.price / 100 : p[key];
  inputs.editor();
};
actions.addLine = () => {
  $('.lines').insertAdjacentHTML('beforeend', invoiceLine());
  inputs.editor();
};
actions.remove = (_, el) => {
  const f = el.form;
  if ($$('fieldset', f).length > 1) el.closest('fieldset').remove();
  inputs[f.dataset.form]?.();
};
forms.editor = async (_, f, button) => {
  let x = readInvoice(f);
  let r = await finance('draft', x, requestId(f));
  await refresh();
  S.form = null;
  history.pushState(null, '', '#invoices/' + r.id);
  render();
  window.scrollTo(0, 0);
  if (button?.value === 'issue') actions.issue(r.id);
};
