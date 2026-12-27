const workerFields = () =>
  select(
    'employee_id',
    'Anställd',
    data('employees').map((e) => [e.id, e.name]),
  ) + field('day', 'Datum', today(), 'date');
views.payroll = () =>
  panel(
    'Personal',
    table(
      ['Anställd', 'Anställningsnummer', 'Födelseår'],
      data('employees').map((x) => [esc(x.name), esc(x.personnel_no), x.birth_year]),
    ),
    btn('employee', 'Ny anställd'),
  ) +
  panel(
    'Körjournal · egen bil',
    table(
      ['Datum', 'Sträcka', 'Ärende', 'Mil', 'Ersättning'],
      data('trips').map((x) => [x.day, esc(x.route), esc(x.purpose), esc(x.distance), numberCell(x.amount)]),
    ),
    data('employees').length ? btn('trip', 'Registrera resa') : '',
  ) +
  panel(
    'Lönekörningar',
    table(
      ['Datum', 'Anställd', 'Brutto', 'Skatt', 'Avgift', 'Netto', ''],
      data('payroll_runs').map((x) => [
        x.day,
        esc(x.basis.name),
        numberCell(x.gross),
        numberCell(x.tax),
        numberCell(x.fee),
        numberCell(x.gross - x.tax + x.reimbursement),
        btn('payslip', 'Lönebesked', x.id),
      ]),
    ),
    data('employees').length ? btn('salary', 'Ny lönekörning', '', 'primary') : '',
  ) +
  link('out', 'Hantera privata utlägg');
actions.employee = () =>
  dialog(
    'Ny anställd',
    formBox(
      'employee',
      field('name', 'Namn') +
        field('personnel_no', 'Anställningsnummer') +
        field('birth_year', 'Födelseår', '', 'number'),
      'Spara',
    ),
  );
forms.employee = async (p) => {
  await saveRow('employees', p);
  await reloadView();
};
actions.trip = () =>
  dialog(
    'Tjänsteresa med egen bil',
    formBox(
      'trip',
      workerFields() +
        field('route', 'Från och till') +
        field('purpose', 'Ärende') +
        amount('distance', 'Antal mil'),
      'Registrera',
    ),
  );
actions.salary = () =>
  dialog(
    'Lön med normal arbetsgivaravgift',
    formBox(
      'salary',
      workerFields() +
        amount('gross', 'Bruttolön') +
        amount('tax', 'Skatteavdrag enligt skattetabell eller beslut') +
        field('basis', 'Skattetabell, kolumn eller beslutsreferens') +
        '<label><input type="checkbox" required> Jag har kontrollerat skatt, normalavgift och bankutbetalning.</label>',
      'Granska',
    ),
  );
function slip(x) {
  return table(
    ['Post', 'Belopp'],
    [
      ['Brutto', x.gross],
      ['Skatt', -x.tax],
      ['Milersättning', x.reimbursement],
      ['Utbetalt', x.gross - x.tax + x.reimbursement],
      ['Arbetsgivaravgift', x.fee],
    ].map(([t, n]) => [t, numberCell(n)]),
  );
}
forms.salary = (p, f) => {
  let rule = data('rules').find(
    (x) => x.kind === 'SE' && x.valid_from <= p.day && x.valid_to >= p.day && x.settings.fee_bp,
  );
  if (!rule) throw Error('Verifierade avgifter saknas för datumet.');
  let gross = ore(p.gross),
    tax = ore(p.tax),
    fee = Math.round((gross * rule.settings.fee_bp) / 10000),
    extra = total(
      data('trips').filter((x) => !x.run_id && x.employee_id === p.employee_id && x.day <= p.day),
      (x) => x.amount,
    );
  const key = requestId(f);
  forms.approveSalary = () =>
    commit('payroll', { ...p, gross, tax, fee, extra }, key, (r) => actions.payslip(r.id));
  dialog(
    'Granska lön',
    formBox('approveSalary', slip({ gross, tax, fee, reimbursement: extra }), 'Godkänn och bokför'),
  );
};
actions.payslip = (id) => {
  const x = findRow('payroll_runs', id);
  dialog(
    'Lönebesked · ' + x.day,
    `<h3>${esc(company().name)} · ${esc(x.basis.name)}</h3>${slip(x)}${btn('print', 'Skriv ut eller spara PDF')}`,
  );
};
