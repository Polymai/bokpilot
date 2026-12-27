views.stripe = () => {
  const rows = data('stripe_rows').filter(within),
    connected = data('connections')[0];
  return (
    (admin()
      ? panel(
          'Företagets Stripe-konto',
          connected
            ? badge(connected.account_id) +
                formBox(
                  'importStripe',
                  grid(field('from', 'Från', period()[0], 'date'), field('to', 'Till', period()[1], 'date')),
                  'Importera transaktioner',
                )
            : stripeConfig.connectClientId
              ? btn('connect', 'Anslut Stripe', '', 'primary')
              : empty('Anslutningen behöver konfigureras.'),
        )
      : '') +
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
forms.importStripe = async (p) => {
  await edge('stripe-import', p);
  await reloadView();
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
