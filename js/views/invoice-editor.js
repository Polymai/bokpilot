const invoiceMarks = {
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
  )}<label>Beskrivning<textarea name="name" rows="2" required maxlength="4000">${esc(x.name)}</textarea></label>${grid(field('qty', 'Antal', x.qty ?? 1, 'number', 'required min=".001" step=".001"'), field('unit', 'Enhet', x.unit || 'st'), amount('price', 'À-pris', (x.price ?? 0) / 100), amount('discount', 'Rabatt %', x.discount || 0, 'min="0" max="100" required'), select('vat', 'Moms', vatOptions, x.vat))}</fieldset>`;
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
  const logo = s.logo && s.logo === company().logo ? S.logo : '';
  const issuer = branded
    ? '<b class="bill-brand"><img src="' + esc(invoiceMarks.polymai) + '" alt="">Polymai</b><span class="bill-by">by CarbMind AB</span>'
    : logo ? '<img class="bill-logo" src="'+esc(logo)+'" alt=""><b>'+esc(s.name)+'</b>' : '<strong>'+esc(s.name)+'</strong>';
  const pair = (k, v) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  const sum = (rows, key) => money(sign * total(rows, (l) => l[key]));
  return `<article class="paper bill-sheet">
    <div class="bill-head">
      <div>${issuer}</div>
      <div><h2>${title}</h2><b>${i.number ? 'Nr ' + esc(i.number) + (i.textRevision ? ' · Texträttelse ' + esc(i.textRevision) + ' · ' + esc(i.correctedDay) : '') : i.is_test ? 'TEST · EJ FÖR BETALNING' : 'UTKAST'}</b></div>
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
      <div><small>Betalning till</small><strong>${esc(s.pay_to || '–')}</strong><small>Referens</small><b>${esc(i.is_test ? '–' : i.number || 'Tilldelas vid utfärdande')}</b></div>
      <div><small>${credit ? 'Krediteras' : quote ? 'Offertbelopp' : i.number ? 'Att betala' : i.is_test ? 'Test · ej för betalning' : 'Utkast · ej för betalning'}</small><strong>${money(sign * i.total)}</strong><b>${quote ? 'Giltig till' : credit ? 'Datum' : 'Förfallodatum'} ${esc(i.due)}</b></div>
    </div>
    <div class="bill-foot"><div><b>${esc(s.name)}</b><br>${esc(s.address)}</div><div>Org.nr ${esc(s.org)}<br>Momsnr ${esc(s.vat_id)}</div></div>
  </article>`;
}
views.editor = () => {
  const i = S.form || findRow('invoices', S.param) || {};
  if (i.ready_to_issue || (i.status && i.status !== 'draft')) return invoiceDetail(i);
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
        i.is_test ? [['test','Testfaktura']] : [
          ['invoice', 'Faktura'],
          ['quote', 'Offert'],
          ...(!i.id ? [['test','Testfaktura']] : []),
        ],
        i.is_test ? 'test' : i.kind,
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
    '<label>Meddelande till kunden och villkor<textarea name="memo" rows="4" maxlength="4000" placeholder="Skriv en hälsning, betalningsvillkor eller grund för momsfrihet.">' + esc(i.memo) + '</textarea></label>' +
    row(
      submit('Spara utkast'),
      btn('previewInvoice', 'Förhandsgranska PDF', '', '', 'Eye'),
      book() && !i.is_test ? '<button type="submit" value="prepare">Gå till granskning</button>' : '',
    );
  return grid(
    panel(
      i.copiedFrom ? 'Nytt utkast från ' + i.copiedFrom : 'Uppgifter',
      formBox('editor', body, null, i.id).replace('<form ', '<form data-revision="' + esc(i.revision) + '" '),
    ),
    `<div id="preview">${invoicePaper({ seller: company(), kind: 'invoice', day: today(), due: plusDays(today(), 30), lines: [], total: 0, ...i })}</div>`,
  );
};
function readInvoice(f) {
  const { kind, customer_id, day, due, memo, service_day } = Object.fromEntries(new FormData(f)),
    lines = $$('.line', f).map((el) => {
      const x = Object.fromEntries($$('input,select,textarea', el).map((y) => [y.name, y.value]));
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
    kind: kind==='test' ? 'invoice' : kind,
    is_test: kind==='test',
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
  const prepare = $('[data-form=editor] [value=prepare]');
  if (prepare) prepare.hidden=x.is_test;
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
  const w = S.w, review = button?.value === 'prepare';
  x.prepare = review && !x.is_test && x.kind === 'invoice';
  const r = await finance('draft', x, requestId(f));
  if (S.w !== w) return;
  await refresh();
  if (S.w !== w) return;
  S.form = null;
  history.pushState(null, '', '#invoices/' + r.id);
  render();
  window.scrollTo(0, 0);
  if (review && x.kind === 'quote') actions.issue(r.id);
};
