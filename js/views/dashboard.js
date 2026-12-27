function stats(list) {
  return (
    '<div class="metrics">' +
    list
      .map(
        ([name, value, route]) =>
          `<a href="#${route}"><small>${esc(name)}</small><strong>${money(value)}</strong>${icon('ArrowUpRight')}</a>`,
      )
      .join('') +
    '</div>'
  );
}
views.dashboard = () => {
  const { income, cost, profit, cash, vat } = resultTotals(),
    unpaid = outstandingAt(period()[1]),
    tasks = [
      ...openInvoices()
        .filter((x) => x.due < today() && x.day <= period()[1])
        .map((x) => ['invoices/' + x.id, 'Förfallen faktura ' + x.number, x.customer.name, x.due]),
      ...(book() && Array.isArray(S.checks?.rows) ? [] : controls()),
      ...data('schedules')
        .filter((x) => x.active && x.next_day <= today())
        .map((x) => ['invoices/' + x.invoice_id, 'Skapa återkommande faktura', 'Nytt utkast', x.next_day]),
    ];
  if (!data('vouchers').length && !tasks.length && write())
    tasks.push(
      ['settings', 'Fyll i betalningsuppgifter', 'Företagsinställningar', ''],
      ['registers', 'Lägg till första kunden', 'Kundregister', ''],
      ['documents', 'Ladda upp ett kvitto', 'Dokumentarkiv', ''],
    );
  return (
    stats([
      ['Omsättning', income, 'reports'],
      ['Kostnader', cost, 'reports'],
      ['Resultat', profit, 'reports'],
      ['Likviditet', cash, 'reports/balance'],
      ['Moms att redovisa', vat, 'reports/vat'],
      ['Obetalt av kunder', total(unpaid, (x) => x.total - x.paid), 'invoices'],
    ]) +
    periodChecklist(true) +
    grid(
      panel('Intäkter och kostnader', chart(), badge(S.year)),
      panel(
        'Övrigt att göra',
        tasks.length
          ? tasks
              .map(
                ([path, t, sub, date]) =>
                  `<a class="task" href="#${path}">${icon('CircleCheck')}<span>${esc(t)}<small>${esc(sub)} · ${esc(date)}</small></span>${icon('ChevronRight')}</a>`,
              )
              .join('')
          : empty('Inga fler uppgifter utöver checklistan.'),
        badge(tasks.length),
      ),
    ) +
    panel(
      'Senaste verifikationer',
      voucherList(
        data('vouchers')
          .filter(within)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5),
      ),
      link('accounting', 'Visa alla'),
    )
  );
};
