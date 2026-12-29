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
function extraTasks(checks) {
  const end = period()[1], now = today();
  const tasks = [
    ...openInvoices()
      .filter(x => x.due < now && x.day <= end)
      .map(x => ['invoices/' + x.id, 'Förfallen faktura ' + x.number, x.customer.name, x.due]),
    ...(checks ? [] : controls()),
    ...data('schedules')
      .filter(x => x.active && x.next_day <= now && x.next_day <= end)
      .map(x => ['invoices/' + x.invoice_id, 'Skapa återkommande faktura', 'Nytt utkast', x.next_day]),
  ];
  if (!data('vouchers').length && write()) {
    if (admin() && !company().pay_to) tasks.push(['settings', 'Fyll i betalningsuppgifter', 'Mitt företag']);
    if (!data('contacts').some(x => x.kind === 'customer'))
      tasks.push(['registers/customer', 'Lägg till första kunden', 'Kunder']);
    if (!data('documents').length) tasks.push(['out', 'Ladda upp ett kvitto', 'Inköp & utlägg']);
  }
  const reminder=openingReminder();
  if(reminder)tasks.unshift(['settings/years','Vid årets början · '+S.year,reminder]);
  return tasks;
}
function taskCount() {
  const checks = currentPeriodChecks();
  return (checks?.filter(x => x.state !== 'ok').length || 0) + extraTasks(checks).length;
}
views.tasks = () => {
  const checks = currentPeriodChecks();
  const tasks = extraTasks(checks);
  const links = tasks.map(([path, title, sub, date]) =>
    '<a class="task" href="#' + esc(path) + '">' + icon('CircleCheck') + '<span>' + esc(title) +
    '<small>' + esc([sub, date].filter(Boolean).join(' · ')) + '</small></span>' + icon('ChevronRight') + '</a>');
  return periodChecklist() + (tasks.length || !checks
    ? panel(checks ? 'Övriga uppgifter' : 'Uppgifter',
      links.join('') || empty('Inga övriga uppgifter att visa.'), badge(tasks.length))
    : '');
};
function bankFlow() {
  const rows = data('bank_rows').filter(within);
  const incoming = total(rows, x => Math.max(0, x.amount));
  const outgoing = total(rows, x => Math.max(0, -x.amount));
  const bar = (label, amount) => '<div class="flow-amount"><div class="row spread"><span>' + label +
    '</span><strong>' + money(amount) + '</strong></div><div aria-hidden="true"><i style="width:' +
    (amount / Math.max(incoming, outgoing, 1) * 100) + '%"></i></div></div>';
  return panel('På bankkontot', rows.length
    ? bar('Pengar in', incoming) + bar('Pengar ut', outgoing) +
      '<small>Visar ' + rows.length + (rows.length === 1 ? ' importerad bankrad' : ' importerade bankrader') +
      ' för vald period.</small>'
    : empty('Det finns inga importerade bankrader för vald period.'),
    link('bank', rows.length ? 'Visa transaktioner' : 'Till banken', 'ArrowUpRight'));
}
views.dashboard = () => {
  const { income, cost, profit, cash, vat } = resultTotals(),
    unpaid = outstandingAt(period()[1]);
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
      bankFlow(),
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
