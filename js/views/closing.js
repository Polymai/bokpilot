views.closing = () => {
  const tasks = ['Bank', 'Reskontra', 'Moms', 'Periodiseringar'],
    steps = data('closing_steps').filter((x) => x.year === S.year),
    open = [...openInvoices(), ...openBills()].filter((x) => !x.booked && x.day <= S.year + '-12-31');
  return (
    panel(
      'Bokslut ' + S.year,
      table(
        ['Moment', 'Underlag', 'Ansvarig', ''],
        tasks.map((t, i) => {
          let s = steps.find((x) => x.name === t);
          return [
            link(['bank', 'invoices/open', 'reports/vat', 'periods'][i], t),
            esc(s?.evidence) || 'Ej granskat',
            esc(data('workspace_members').find((x) => x.user_id === s?.actor)?.email),
            book() ? btn('step', 'Intyga', t) : '',
          ];
        }),
      ) + (book() ? btn('closeYear', 'Stäng år och överför saldon', '', 'primary') : ''),
    ) +
    panel(
      'Obetalda poster att boka',
      table(
        ['Referens', 'Kvar', ''],
        open.map((x) => [
          esc(x.party || x.customer.name),
          numberCell(x.total - x.paid),
          book() ? btn('accrue', 'Boka vid årsskiftet', x.id) : '',
        ]),
      ),
    ) +
    panel(
      'Kontroller',
      controls(S.year + '-01-01', S.year + '-12-31')
        .map(([path, label, name]) => row(link(path, label), esc(name)))
        .join('') || empty('Inga öppna kontroller.'),
    )
  );
};
actions.step = (name) =>
  dialog(
    name,
    formBox(
      'step',
      field('year', 'År', S.year, 'number', 'readonly') +
        field('name', 'Moment', name, 'text', 'readonly') +
        field('evidence', 'Hänvisning till kontrollerat underlag'),
      'Intyga',
    ),
  );
actions.accrue = (id) =>
  confirmAction('Årsskiftesbokning', 'Boka återstående belopp den 31 december.', () =>
    commit(
      'accrue',
      { id, type: findRow('bills', id) ? 'bill' : 'invoice', day: S.year + '-12-31' },
      'accrue:' + id,
    ),
  );
actions.closeYear = () =>
  confirmAction('Stäng räkenskapsåret', 'Kontrollera årets resultat. Låsningen är permanent.', () =>
    commit('close', { year: S.year }, 'close:' + S.year),
  );
