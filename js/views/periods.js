views.periods = () =>
  panel(
    'Räkenskapsår',
    row(
      ...data('years').map((y) => badge(y.year + (y.closed ? ' · Stängt' : ' · Öppet'))),
      book() ? btn('year', 'Lägg till år') : '',
      book() ? btn('journal', 'Ingående balans', 'opening') : '',
    ) +
      table(
        ['Period', 'Status', 'Öppna kontroller', ''],
        months.map((t, i) => {
          let m = S.year + '-' + String(i + 1).padStart(2, '0'),
            locked =
              data('periods').some((x) => x.month === m && x.locked) ||
              data('years').find((y) => y.year === S.year)?.closed;
          return [
            t,
            badge(locked ? 'Låst' : 'Öppen'),
            controls(m + '-01', m + '-31').length,
            book() && !locked ? (i === 11 ? link('closing', 'Bokslut') : btn('lock', 'Lås', m)) : '',
          ];
        }),
      ),
  ) +
  panel(
    'Ingående balans',
    table(
      ['Konto', 'Saldo'],
      data('openings')
        .filter((o) => o.year === S.year)
        .map((o) => [link('reports/ledger/' + o.account, o.account), numberCell(o.amount)]),
      'Inga registrerade ingående saldon.',
    ),
  ) +
  panel(
    'Avskrivningar och periodiseringar',
    table(
      ['Plan', 'Konton', 'Bokfört', 'Nästa belopp', ''],
      data('plans_finance').map((x) => [
        esc(x.name),
        esc(x.debit + ' / ' + x.credit),
        x.completed + ' / ' + x.months,
        x.completed < x.months
          ? numberCell(
              Math.round((x.total * (x.completed + 1)) / x.months) -
                Math.round((x.total * x.completed) / x.months),
            )
          : 'Klar',
        book() && x.completed < x.months ? btn('installment', 'Bokför nästa', x.id) : '',
      ]),
    ),
    book() ? btn('plan', 'Ny plan') : '',
  ) +
  panel(
    'Valutakurser',
    table(
      ['Datum', 'Valuta', 'Kurs i SEK', 'Källa'],
      data('rates').map((x) => [x.day, x.currency, esc(x.rate), esc(x.source)]),
    ),
    book() ? btn('rate', 'Ny kurs') : '',
  );
actions.lock = (m) =>
  confirmAction('Lås period', m + ' · Perioden kan inte öppnas igen.', () =>
    commit('lock', { month: m }, 'lock:' + m),
  );
actions.year = () => dialog('Nytt år', formBox('year', field('year', 'År', +S.year + 1, 'number'), 'Spara'));
actions.rate = () =>
  dialog(
    'Ny valutakurs',
    formBox(
      'rate',
      field('day', 'Datum', today(), 'date') +
        field('currency', 'Valuta', 'EUR') +
        field('rate', 'SEK per enhet', '', 'number', 'required min=".000001" step=".000001"') +
        field('source', 'Källa'),
      'Spara',
    ),
  );
actions.plan = () =>
  dialog(
    'Ny plan',
    formBox(
      'plan',
      select('kind', 'Typ', ['Avskrivning', 'Periodisering']) +
        field('name', 'Beskrivning') +
        amount('total', 'Totalt belopp') +
        field('months', 'Antal månader', 12, 'number') +
        field('day', 'Första månad', today(), 'date') +
        grid(
          select('debit', 'Debet', accountOptions(), '7832'),
          select('credit', 'Kredit', accountOptions(), '1229'),
        ),
      'Spara plan',
    ),
  );
forms.plan = (p, f) => commit('plan', { ...p, total: ore(p.total) }, requestId(f));
actions.installment = (id) => {
  let x = findRow('plans_finance', id);
  confirmAction('Bokför nästa period', x.name + ' · ' + x.debit + ' / ' + x.credit, () =>
    commit('installment', { id, completed: x.completed }, id + ':' + x.completed),
  );
};
