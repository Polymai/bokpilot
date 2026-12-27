function stripeKeyForm(connection) {
  return formBox(
    'stripeKey',
    '<p>Använd en <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener noreferrer">begränsad nyckel i Stripe ↗</a> med enbart läsbehörighet för kontouppgifter, saldotransaktioner, betalningar, återbetalningar, utbetalningar och fakturor.</p>' +
      field(
        'stripeToken',
        'Begränsad API-nyckel',
        '',
        'password',
        'required maxlength="265" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="rk_live_… eller rk_test_…"',
      ) +
      '<small>Nyckeln sparas krypterad för ' +
      esc(company().name) +
      '. Använd testnycklar bara i ett testföretag.</small>' +
      '<output role="status" aria-live="polite" style="overflow-wrap:anywhere"></output>' +
      row(
        '<button type="submit" value="check">Testa anslutning</button>',
        '<button type="submit" value="save" class="primary">' +
          (connection ? 'Byt nyckel' : 'Spara anslutning') +
          '</button>',
      ),
    '',
    connection?.id || '',
  );
}
function stripeConnection(connected) {
  if (!connected)
    return (
      stripeKeyForm() +
      (stripeConfig.connectClientId
        ? '<details><summary>Alternativ anslutning</summary>' +
          btn('connect', 'Anslut via Stripe Connect') +
          '</details>'
        : '')
    );
  const direct = !!connected.key_mode;
  return (
    row(
      badge(direct ? (connected.key_mode === 'live' ? 'Skarpt läge' : 'Testläge') : 'Stripe Connect'),
      '<strong style="overflow-wrap:anywhere">' + esc(connected.account_id) + '</strong>',
    ) +
    (connected.key_mode === 'test'
      ? '<p>Testdata sparas i det här företaget. Använd bara ett testföretag.</p>'
      : '') +
    formBox(
      'importStripe',
      grid(field('from', 'Från', period()[0], 'date'), field('to', 'Till', period()[1], 'date')),
      'Synkronisera transaktioner och fakturor',
      connected.id,
    ) +
    (direct
      ? '<details><summary>Byt nyckel</summary>' +
        stripeKeyForm(connected) +
        '</details>' +
        btn('removeStripeKey', 'Koppla från', connected.id, 'quiet')
      : '')
  );
}
inputs.stripeKey = (input) => {
  input.form.querySelector('output').textContent = '';
};
forms.stripeKey = async (p, f, button) => {
  const save = button?.value === 'save';
  const output = f.querySelector('output');
  output.textContent = '';
  const token = p.stripeToken.trim();
  if (!/^rk_(live|test)_/.test(token)) {
    f.reset();
    throw Error('Använd en begränsad nyckel som börjar med rk_live_ eller rk_test_.');
  }
  if (save) f.reset();
  const result = await edge(save ? 'stripe-key-save' : 'stripe-key-check', {
    token,
    connection_id: f.dataset.id,
  });
  if (!save) {
    output.textContent =
      'Anslutningen fungerar · ' +
      result.account_id +
      (result.key_mode === 'live' ? ' · Skarpt läge' : ' · Testläge') +
      '. Nyckeln är inte sparad.';
    return;
  }
  await reloadView();
  const sync = $('.stripe-sync');
  if (sync) sync.open = true;
  notify('Stripe är anslutet. Välj period för synkronisering.');
};
actions.removeStripeKey = (id) =>
  confirmAction(
    'Koppla från Stripe?',
    'Den sparade nyckeln tas bort för ' +
      company().name +
      '. Importerade uppgifter finns kvar. Nyckeln kan återkallas i Stripe.',
    async () => {
      await edge('stripe-key-delete', { connection_id: id });
      await reloadView();
      notify('Stripe har kopplats från.');
    },
  );
function stripePayments(i) {
  return data('stripe_rows').filter(
    (t) =>
      ['charge', 'payment'].includes(t.kind) &&
      (t.invoice_ref === i.external_id || (i.charge_ref && i.charge_ref === t.source_id)),
  );
}
function stripeBill(t) {
  const hits = data('stripe_invoices').filter(
    (i) => i.external_id === t.invoice_ref || (i.charge_ref && i.charge_ref === t.source_id),
  );
  return hits.length === 1 ? hits[0] : null;
}
function stripeStatus(i) {
  return (
    { paid: 'Betald', open: 'Obetald', void: 'Makulerad', draft: 'Utkast', uncollectible: 'Osäker fordran' }[
      i.status
    ] || 'Kontrollera'
  );
}
function stripeTaxReview(i) {
  const info = i?.tax_info;
  if (!info) return 'Synkronisera för momsuppgifter';
  if (!info.country) return 'Kundland saknas';
  if (info.country !== 'SE') return info.country + ' · Kontrollera moms';
  if (info.review) return 'Kontrollera momsunderlaget';
  if (!Number.isSafeInteger(info.tax)) return 'Moms saknas i Stripe';
  return info.tax === 0 ? 'Kontrollera nollmoms' : '';
}
function stripeVatRate(i) {
  const info = i?.tax_info;
  if (!info || info.country !== 'SE' || info.review || i.status !== 'paid' || i.amount !== i.paid) return '';
  if (info.tax == null) return company().stripe_vat || '';
  if (!info.tax || !i.amount || (info.excl != null && info.excl + info.tax !== i.amount)) return '';
  const rates = [6, 12, 25].filter((r) => Math.round((i.amount * r) / (100 + r)) === info.tax);
  return rates.length === 1 ? rates[0] : '';
}
function stripeFx(i) {
  const linked = stripePayments(i);
  if (
    i.status !== 'paid' ||
    i.paid <= 0 ||
    i.paid !== i.amount ||
    linked.length !== 1 ||
    stripeBill(linked[0])?.id !== i.id ||
    linked[0].currency !== 'sek' ||
    linked[0].gross <= 0
  )
    return null;
  return { gross: linked[0].gross, rate: linked[0].gross / i.paid };
}
function stripeInvoiceInfo(i) {
  const info = i.tax_info,
    fx = stripeFx(i),
    amount = (value) => (Number.isSafeInteger(value) ? money(value, i.currency) : 'Ej angivet');
  const lines = [
    ['Status', stripeStatus(i)],
    ['Kundland', info?.country || 'Saknas'],
    ['Exkl. moms', amount(info?.excl ?? (info?.tax != null ? i.amount - info.tax : null))],
    ['Moms enligt Stripe', amount(info?.tax)],
    ['Fakturabelopp', amount(i.amount)],
    ['Betalt', amount(i.paid)],
    ['Brutto i SEK', fx ? money(fx.gross) : 'Ingen entydig SEK-betalning'],
  ];
  if (fx && i.currency !== 'sek')
    lines.push([
      'Effektiv växelkurs',
      '1 ' +
        i.currency.toUpperCase() +
        ' ≈ ' +
        fx.rate.toLocaleString('sv-SE', { maximumFractionDigits: 5 }) +
        ' SEK',
    ]);
  return (
    '<dl class="stripe-facts">' +
    lines.map(([k, v]) => '<div><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>').join('') +
    '</dl>' +
    (stripeTaxReview(i) ? empty(stripeTaxReview(i)) : '')
  );
}
actions.stripeOriginal = async (id) => {
  const i = findRow('stripe_invoices', id),
    w = S.w;
  const title = 'Faktura ' + (i.number || i.external_id);
  if (!admin() || !data('connections')[0])
    return dialog(
      title,
      stripeInvoiceInfo(i) + empty('En administratör med anslutet Stripe-konto kan hämta originalet.'),
    );
  const result = await edge('stripe-original', { id, connection_id: data('connections')[0].id });
  if (w !== S.w) return;
  const anchor = (url, label, style) =>
    url
      ? '<a target="_blank" rel="noopener noreferrer" class="button ' +
        style +
        '" href="' +
        esc(url) +
        '">' +
        label +
        '</a>'
      : '';
  dialog(
    title,
    stripeInvoiceInfo({ ...i, ...result }) +
      row(anchor(result.hosted, 'Öppna i Stripe ↗', ''), anchor(result.pdf, 'Ladda ner PDF', 'primary')) +
      (!result.pdf ? empty('Stripe har ingen tillgänglig PDF för den här fakturan.') : ''),
  );
};
function stripeInvoiceList(invoices) {
  const paid = invoices.filter((i) => i.status === 'paid');
  const all = S.param === 'all';
  return panel(
    'Fakturor',
    row(
      badge(paid.length + ' betalda'),
      invoices.length > paid.length
        ? link(
            all ? 'stripe/invoices' : 'stripe/all',
            all ? 'Visa bara betalda' : 'Visa även övriga (' + (invoices.length - paid.length) + ')',
          )
        : '',
    ) +
      table(
        ['Faktura', 'Status', 'Belopp', 'Moms enligt Stripe', 'Brutto i SEK', 'Underlag'],
        (all ? invoices : paid).map((i) => {
          const fx = stripeFx(i),
            review = stripeTaxReview(i);
          return [
            btn('stripeOriginal', i.number || i.external_id, i.id, 'quiet') +
              '<br><small>' +
              esc(i.day) +
              '</small>',
            badge(stripeStatus(i)),
            money(i.amount, i.currency),
            (i.tax_info?.tax != null ? money(i.tax_info.tax, i.currency) : '–') +
              (review ? '<br><small>' + esc(review) + '</small>' : ''),
            fx ? money(fx.gross) : '–',
            btn('stripeOriginal', admin() ? 'Visa / PDF' : 'Visa', i.id),
          ];
        }),
        'Inga betalda fakturor för perioden.',
      ),
  );
}
function stripeTransferList(payouts) {
  const hits = stripeCandidates();
  return panel(
    'Utbetalningar',
    '<p>Jämför Stripes nettobelopp med insättningen på banken. Granska underlaget före matchning.</p>' +
      table(
        ['Datum', 'Till banken', 'Differens', 'Underlag', 'Bank'],
        payouts.map((p) => {
          const g = stripeSettlement(p),
            hit = hits.find((x) => x.p.id === p.id);
          return [
            esc(p.day),
            money(-p.net, p.currency),
            g.members.length ? money(g.difference, p.currency) : '–',
            btn('stripeGroup', p.voucher_id ? 'Bokförd' : g.reason || 'Klar för matchning', p.id, 'quiet'),
            p.bank_id
              ? badge('Avstämd')
              : hit
                ? btn('stripeDeposit', 'Förslag · ' + hit.b.day, p.id)
                : link('bank', 'Öppna bank'),
          ];
        }),
        'Inga utbetalningar för perioden.',
      ),
  );
}
actions.stripeDeposit = (id) => {
  const hit = stripeCandidates().find((x) => x.p.id === id);
  if (!hit) throw Error('Kontrollera bankinsättningen igen.');
  const { p, b } = hit,
    g = stripeSettlement(p);
  dialog(
    'Granska bankinsättning',
    '<p>Stripe · ' +
      esc(p.day) +
      ' · ' +
      esc(p.source_id) +
      '</p><p>' +
      esc(b.day) +
      ' · ' +
      esc(b.reference) +
      ' · ' +
      money(b.amount) +
      '</p>' +
      (g.ready && book()
        ? formBox(
            'stripeDeposit',
            '<input type="hidden" name="bank" value="' +
              esc(b.id) +
              '"><label><input type="checkbox" required> Jag har kontrollerat att insättningen avser den här utbetalningen.</label>',
            'Godkänn och bokför överföringen',
            id,
          )
        : empty(g.reason || 'Bokföringsbehörighet krävs.')),
  );
};
forms.stripeDeposit = (p, f) => {
  const hit = stripeCandidates().find((x) => x.p.id === f.dataset.id);
  if (!hit || hit.b.id !== p.bank || !stripeSettlement(hit.p).ready) throw Error('Granska avräkningen igen.');
  return commit(
    'match',
    { rows: [{ kind: 'payout', bank: hit.b.id, target: hit.p.id, amount: hit.b.amount }] },
    requestId(f),
  );
};
actions.stripeGroup = (id) => {
  const p = findRow('stripe_rows', id),
    g = stripeSettlement(p);
  const fees = total(g.members, (t) => t.fee + (t.kind === 'stripe_fee' ? -t.gross : 0));
  dialog(
    'Utbetalning · ' + p.day,
    '<p>' +
      esc(p.source_id) +
      '</p>' +
      row(badge('Till banken ' + money(-p.net, p.currency)), badge('Avgifter ' + money(fees, p.currency))) +
      (g.reason ? empty(g.reason) : '') +
      stripeTransactions(g.members),
  );
};
function stripeTransactions(rows) {
  return table(
    ['Datum', 'Händelse', 'Brutto', 'Avgift', 'Netto', 'Status'],
    rows.map((t) => {
      const i = stripeBill(t);
      const label =
        {
          charge: 'Betalning',
          payment: 'Betalning',
          stripe_fee: 'Stripe-avgift',
          refund: 'Återbetalning',
          payment_refund: 'Återbetalning',
          payout: 'Utbetalning',
        }[t.kind] || t.kind;
      return [
        esc(t.day),
        esc(label) +
          '<br>' +
          (i
            ? btn('stripeOriginal', i.number || i.external_id, i.id, 'quiet')
            : '<small>' + esc(t.reference) + '</small>'),
        ...['gross', 'fee', 'net'].map((k) => money(t[k], t.currency)),
        t.voucher_id
          ? link('accounting/' + t.voucher_id, 'Bokförd')
          : book() && t.currency === 'sek' && t.kind !== 'payout'
            ? btn('stripeReview', 'Granska', t.id)
            : badge('Manuell kontroll'),
      ];
    }),
    'Inga transaktioner för perioden.',
  );
}
views.stripe = () => {
  const rows = data('stripe_rows')
      .filter(within)
      .sort((a, b) => b.day.localeCompare(a.day)),
    invoices = data('stripe_invoices')
      .filter(within)
      .sort((a, b) => b.day.localeCompare(a.day)),
    payouts = rows.filter((t) => t.kind === 'payout'),
    payments = rows.filter((t) => t.kind !== 'payout'),
    connection = data('connections')[0],
    tab =
      S.param === 'all' ? 'invoices' : ['invoices', 'payouts'].includes(S.param) ? S.param : 'transactions';
  const tabs = [
    ['transactions', 'Transaktioner', payments.length],
    ['invoices', 'Fakturor', invoices.length],
    ['payouts', 'Utbetalningar', payouts.length],
  ];
  return (
    (admin()
      ? connection
        ? '<details class="panel stripe-sync"><summary>Synkronisera och hantera Stripe-kontot</summary>' +
          stripeConnection(connection) +
          '</details>'
        : panel('Företagets Stripe-konto', stripeConnection(connection))
      : '') +
    '<div class="tabs stripe-tabs">' +
    tabs
      .map(([id, label, n]) => link('stripe/' + id, label + ' · ' + n, '', tab === id ? 'active' : ''))
      .join('') +
    '</div>' +
    (tab === 'invoices'
      ? stripeInvoiceList(invoices)
      : tab === 'payouts'
        ? stripeTransferList(payouts)
        : panel('Transaktioner', stripeTransactions(payments)))
  );
};
actions.connect = () => redirect('create-connect-onboarding');
forms.importStripe = async (p, f) => {
  await edge('stripe-import', { ...p, connection_id: f.dataset.id });
  await reloadView();
  notify('Transaktioner och fakturor har synkroniserats.');
};
function stripeVatPreview(z, rate) {
  if (rate === '') return 'Välj momssats efter kontroll av underlaget.';
  const tax = Math.sign(z.gross) * Math.round((Math.abs(z.gross) * Number(rate)) / (100 + Number(rate)));
  return 'Exkl. moms ' + money(z.gross - tax) + ' · Moms ' + money(tax) + ' · Inkl. moms ' + money(z.gross);
}
actions.stripeReview = (id) => {
  const z = findRow('stripe_rows', id),
    bill = stripeBill(z),
    fee = z.kind === 'stripe_fee',
    rate = fee
      ? 0
      : bill && stripeFx(bill) && ['charge', 'payment'].includes(z.kind)
        ? stripeVatRate(bill)
        : '';
  const label =
    rate !== '' && !fee
      ? bill?.tax_info?.tax == null
        ? 'Företagets moms­förslag. Kontrollera mot underlaget.'
        : 'Förslag från Stripes fakturabelopp. Kontrollera före bokföring.'
      : '';
  dialog(
    'Granska transaktion',
    formBox(
      'stripe',
      empty(z.reference + ' · ' + money(z.gross) + ' · avgift ' + money(z.fee)) +
        (fee
          ? '<p>Separat Stripe-avgift. Ingen försäljningsmoms beräknas.</p>'
          : (bill
              ? stripeInvoiceInfo(bill)
              : empty('Kontrollera kundland och moms mot originalunderlaget.')) +
            (z.gross > 0
              ? select(
                  'invoice',
                  'Matcha mot faktura',
                  [
                    ['', 'Separat transaktion'],
                    ...openInvoices()
                      .filter((x) => x.total - x.paid >= z.gross)
                      .map((x) => [x.id, x.number + ' · ' + x.customer.name]),
                  ],
                  '',
                  'data-change="stripeVat"',
                )
              : '') +
            '<div class="stack" data-stripe-tax>' +
            select(
              'vat',
              'Moms vid separat försäljning',
              [['', 'Välj momssats'], ...vatOptions],
              rate,
              'required data-change="stripeVat"',
            ) +
            '<small>' +
            esc(label) +
            '</small><output>' +
            stripeVatPreview(z, rate) +
            '</output></div>') +
        '<label><input type="checkbox" required> Jag har granskat underlaget, momsen och att beloppet inte redan bokförts.</label>',
      'Bokför',
      id,
    ),
  );
};
changes.stripeVat = (el) => {
  const f = el.form,
    section = $('[data-stripe-tax]', f),
    linked = !!f.elements.invoice?.value;
  section.hidden = linked;
  f.elements.vat.disabled = linked;
  $('output', section).textContent = stripeVatPreview(
    findRow('stripe_rows', f.dataset.id),
    f.elements.vat.value,
  );
};
forms.stripe = (p, f) => {
  const t = findRow('stripe_rows', f.dataset.id);
  return commit(
    'stripe',
    { ...p, vat: t.kind === 'stripe_fee' ? 0 : p.vat, invoice: p.invoice || null, id: t.id },
    requestId(f),
  );
};
