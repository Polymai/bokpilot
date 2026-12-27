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
views.stripe = () => {
  const rows = data('stripe_rows').filter(within);
  return (
    (admin() ? panel('Företagets Stripe-konto', stripeConnection(data('connections')[0])) : '') +
    panel(
      'Transaktioner och utbetalningar',
      table(
        ['Datum', 'Typ', 'Referens', 'Brutto', 'Avgift', 'Netto', 'Status'],
        rows.map((x) => [
          x.day,
          esc(x.kind),
          esc(x.reference),
          ...['gross', 'fee', 'net'].map((k) => money(x[k], x.currency)),
          x.voucher_id
            ? link('accounting/' + x.voucher_id, 'Bokförd')
            : x.kind === 'payout'
              ? link('bank', 'Matcha i bank')
              : book() && x.currency === 'sek'
                ? btn('stripeReview', 'Granska', x.id)
                : badge('Manuell kontroll'),
        ]),
      ),
    ) +
    panel(
      'Fakturor och abonnemang',
      table(
        ['Datum', 'Faktura', 'Abonnemang', 'Betalt', 'Kopplad betalning'],
        data('stripe_invoices')
          .filter(within)
          .map((i) => [
            i.day,
            esc(i.number || i.external_id),
            esc(i.subscription_ref || '–'),
            money(i.paid, i.currency),
            esc(
              data('stripe_rows').find(
                (r) => r.invoice_ref === i.external_id || (i.charge_ref && r.source_id === i.charge_ref),
              )?.reference || 'Saknas',
            ),
          ]),
        'Ingen faktura under perioden.',
      ),
    ) +
    panel(
      'Avräkningar',
      table(
        ['Utbetalning', 'Brutto', 'Avgifter', 'Returer', 'Netto', 'Differens'],
        rows
          .filter((x) => x.kind === 'payout')
          .map((x) => {
            let group = data('stripe_rows').filter((t) => t.payout_id === x.source_id);
            return [
              esc(x.source_id),
              ...[
                total(group, (t) => Math.max(0, t.gross)),
                total(group, (t) => t.fee),
                total(group, (t) => Math.min(0, t.gross)),
                -x.net,
                total(group, (t) => t.net) + x.net,
              ].map((n) => money(n, x.currency)),
            ];
          }),
      ),
    )
  );
};
actions.connect = () => redirect('create-connect-onboarding');
forms.importStripe = async (p, f) => {
  await edge('stripe-import', { ...p, connection_id: f.dataset.id });
  await reloadView();
  notify('Transaktioner och fakturor har synkroniserats.');
};
actions.stripeReview = (id) => {
  let z = findRow('stripe_rows', id);
  dialog(
    'Granska transaktion',
    formBox(
      'stripe',
      empty(z.reference + ' · ' + money(z.gross) + ' · avgift ' + money(z.fee)) +
        select(
          'invoice',
          'Matcha mot faktura',
          [
            ['', 'Separat transaktion'],
            ...openInvoices()
              .filter((x) => x.total - x.paid >= z.gross && z.gross > 0)
              .map((x) => [x.id, x.number + ' · ' + x.customer.name]),
          ],
          '',
          '',
        ) +
        select('vat', 'Moms vid separat försäljning', vatOptions) +
        '<label><input type="checkbox" required> Jag har kontrollerat momsen och att intäkten inte redan bokförts.</label>',
      'Bokför',
      id,
    ),
  );
};
forms.stripe = (p, f) =>
  commit('stripe', { ...p, invoice: p.invoice || null, id: f.dataset.id }, requestId(f));
