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
  let s = i.seller,
    c = i.customer,
    sign = i.kind === 'credit' ? -1 : 1;
  return `<article class="paper">${i.seller.logo === company().logo && S.logo ? `<img src="${esc(S.logo)}" alt="Företagets logotyp">` : ''}<h2>${{ invoice: 'Faktura', quote: 'Offert', credit: 'Kreditfaktura' }[i.kind]} ${esc(i.number || '· Utkast')}</h2>
 ${grid(`<p><b>${esc(s.name)}</b><br>${esc(s.address)}<br>Org.nr ${esc(s.org)}<br>${esc(s.vat_id)}</p>`, `<p><b>${esc(c?.name || 'Välj kund')}</b><br>${esc(c?.address)}</p>`)}
 <p>Datum ${esc(i.day)} · ${i.kind === 'quote' ? 'Giltig till' : 'Förfallodag'} ${esc(i.due)}</p>${i.service_day && i.service_day !== i.day ? '<p>Leveransdatum ' + esc(i.service_day) + '</p>' : ''}
 ${table(
   ['Beskrivning', 'Antal', 'À-pris', 'Rabatt', 'Moms', 'Netto'],
   i.lines.map((l) => [
     esc(l.name),
     esc(l.qty + ' ' + l.unit),
     numberCell(l.price),
     esc(l.discount) + ' %',
     esc(l.vat) + ' %',
     numberCell(sign * l.net),
   ]),
 )}
 <p>Exkl. moms <b>${money(sign * total(i.lines, (l) => l.net))}</b></p>
 ${[25, 12, 6, 0]
   .filter((v) => i.lines.some((l) => +l.vat === v))
   .map(
     (v) =>
       `<p>Moms ${v} %　${money(
         sign *
           total(
             i.lines.filter((l) => +l.vat === v),
             (l) => l.tax,
           ),
       )}</p>`,
   )
   .join('')}
  <h3>Totalt ${money(sign * i.total)}</h3><p>${esc(i.memo)}</p><p>Betalning till ${esc(s.pay_to)}${i.number ? '<br>Ange referens ' + esc(i.number) : ''}</p></article>`;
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
