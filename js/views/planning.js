views.planning = () => {
  let flows = [
    ...openInvoices().map((x) => [x.due, x.customer.name, x.total - x.paid, 'Kundfordran']),
    ...openBills().map((x) => [
      x.due,
      x.party,
      (x.total - x.paid) * (x.kind === 'incoming' ? 1 : -1),
      'Underlag',
    ]),
    ...data('forecasts').map((x) => [x.day, x.description, x.amount, 'Antagande']),
  ]
    .filter((x) => within({ day: x[0] }))
    .sort();
  let lines = ledger();
  return (
    panel(
      'Budget och utfall',
      table(
        ['Månad', 'Konto', 'Budget', 'Utfall', 'Avvikelse'],
        data('budgets')
          .filter((x) => within({ day: x.month + '-01' }))
          .map((b) => {
            let actual =
              total(
                lines.filter((e) => e.account === b.account && e.day.startsWith(b.month)),
                (e) => e.amount,
              ) * (b.account.startsWith('3') ? -1 : 1);
            return [
              esc(b.month),
              esc(b.account),
              numberCell(b.amount),
              numberCell(actual),
              numberCell(actual - b.amount),
            ];
          }),
      ),
      book() ? btn('budget', 'Ange budget') : '',
    ) +
    panel(
      'Förväntade betalningar',
      table(
        ['Datum', 'Beskrivning', 'Källa', 'Flöde'],
        flows.map(([d, t, s, k]) => [esc(d), esc(t), k, numberCell(s)]),
      ) +
        '<h3>Netto ' +
        money(total(flows, (x) => x[2])) +
        '</h3>',
      book() ? btn('forecast', 'Nytt antagande') : '',
    )
  );
};
actions.budget = () =>
  dialog(
    'Månadsbudget',
    formBox(
      'budget',
      field('month', 'Månad', period()[0].slice(0, 7), 'month') +
        select('account', 'Konto', accountOptions(), '3001') +
        amount('amount', 'Belopp'),
      'Spara',
    ),
  );
actions.forecast = () =>
  dialog(
    'Antagande',
    formBox(
      'forecast',
      field('day', 'Datum', today(), 'date') +
        field('description', 'Beskrivning') +
        amount('amount', 'Flöde med tecken', '', 'required'),
      'Lägg till',
    ),
  );
for (let a of ['budget', 'forecast'])
  forms[a] = async (p) => {
    await saveRow(
      a + 's',
      { ...p, amount: ore(p.amount) },
      null,
      a === 'budget' ? 'workspace_id,month,account' : null,
    );
    await reloadView();
  };
