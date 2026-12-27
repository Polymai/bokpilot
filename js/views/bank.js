views.bank = () => {
  let rows = data('bank_rows')
      .filter(within)
      .sort((a, b) => b.day.localeCompare(a.day) || b.position_no - a.position_no),
    bal = rows.find((x) => x.balance !== null)?.balance,
    stripeHits = new Map(stripeCandidates().map(({ p, b }) => [b.id, p])),
    booked = sumAccounts(/^1930$/, 'ending');
  return (
    (write()
      ? panel(
          'Importera kontoutdrag i SEK',
          formBox(
            'bankFile',
            field('file', 'CSV, Excel eller PDF', '', 'file', 'accept=".csv,.xlsx,.xls,.pdf" required'),
            'Förhandsgranska',
          ),
        )
      : '') +
    (S.bank ? bankPreview() : '') +
    panel(
      'Avstämning',
      row(
        badge('Bokfört ' + money(booked)),
        badge('Banksaldo ' + (bal == null ? 'saknas' : money(bal))),
        badge('Differens ' + (bal == null ? '–' : money(bal - booked))),
      ) +
        table(
          ['Datum', 'Referens', 'Belopp', 'Återstår', ''],
          rows.map((b) => [
            b.day,
            esc(b.reference) +
              (stripeHits.has(b.id)
                ? '<br>' + link('stripe/payouts', 'Möjlig Stripe-utbetalning · ' + stripeHits.get(b.id).day)
                : ''),
            numberCell(b.amount),
            numberCell(Math.abs(b.amount) - b.allocated),
            Math.abs(b.amount) === b.allocated
              ? data('matches')
                  .filter((x) => x.bank_id === b.id)
                  .map((x) => link('accounting/' + x.voucher_id, 'Avstämd'))
                  .join(' ')
              : book()
                ? row(
                    btn('match', 'Matcha', b.id),
                    btn('dismiss', b.dismissed ? 'Ångra' : 'Avvisa förslag', b.id, 'quiet'),
                  )
                : badge('Öppen'),
          ]),
          'Inga transaktioner för perioden.',
        ),
      book() ? btn('batch', 'Matcha alla', '', 'primary') : '',
    ) +
    panel(
      'Importer',
      table(
        ['Fil', 'Datum', 'Nya rader'],
        data('imports').map((i) => [esc(i.name), i.created_at.slice(0, 10), i.rows_count]),
      ),
    )
  );
};
async function bankText(file) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
forms.bankFile = async (p) => {
  const f = p.file;
  if (S.bank) {
    S.bank = null;
    render();
  }
  if (f.size > 8000000) throw Error('Max 8 MB.');
  let pdf = /\.pdf$/i.test(f.name),
    raw = /\.csv$/i.test(f.name)
      ? csvRows(await bankText(f))
      : (await edge('bank-file', { file: await base64(f), pdf })).rows;
  if (raw.length < 2) throw Error('Hittade inga transaktioner.');
  const header = raw.findIndex(isBankHeader);
  if (header > 0) raw = raw.slice(header);
  if (raw.length < 2) throw Error('Hittade inga transaktioner.');
  const headers = raw.shift();
  const { currency, ...cols } = bankColumns(headers);
  if (currency && raw.some((r) => !/^(SEK)?$/i.test(String(r[currency] ?? '').trim())))
    throw Error('Kontoutdraget innehåller en annan valuta. Välj ett utdrag i SEK.');
  S.bank = { name: f.name, raw, headers, pdf, cols };
  render();
};
function bankPreview() {
  const { headers, rows, raw, pdf, cols, name } = S.bank,
    opts = [['', 'Ej vald'], ...headers.map((t, i) => [i, t])],
    split = !pdf && cols.day && cols.reference && cols.debit && cols.credit && !cols.amount,
    fields = grid(
      ...[
        ['day', 'Datum'],
        ['reference', 'Referens'],
        ['amount', 'Belopp (gemensam kolumn)'],
        ['debit', 'Debet (ut från kontot)'],
        ['credit', 'Kredit (in på kontot)'],
        ['balance', 'Saldo'],
      ].map(([k, t]) => select(k, t, opts, cols[k], ['day', 'reference'].includes(k) ? 'required' : '')),
    );
  return panel(
    'Granska import',
    empty(
      (pdf ? 'PDF-tolkning är osäker. Kontrollera varje rad. ' : '') +
        raw.length + ' transaktioner · ' + name +
        (split
          ? ' · Datum: ' + headers[cols.day] + ' · In: ' + headers[cols.credit] + ' · Ut: ' + headers[cols.debit]
          : ' · ' + raw[0].join(' / ')),
    ) +
      formBox(
        'mapping',
        split ? '<details><summary>Visa eller ändra kolumner</summary>' + fields + '</details>' : fields,
        'Kontrollera rader',
      ) +
      (rows
        ? table(
            ['Datum', 'Referens', 'Belopp', 'Saldo', 'Status'],
            rows.map((r) => [
              r.day,
              esc(r.reference),
              numberCell(r.amount),
              r.balance === null ? '–' : numberCell(r.balance),
              badge(r.duplicate ? 'Dubblett' : 'Ny'),
            ]),
          ) + btn('approveImport', 'Godkänn nya rader', '', 'primary')
        : ''),
  );
}
inputs.mapping = () => {
  const approve = $('[data-do="approveImport"]');
  if (approve) approve.disabled = true;
};
forms.mapping = async (p) => {
  if (p.amount === '' && (p.debit === '' || p.credit === ''))
    throw Error('Välj belopp eller separata kolumner för debet och kredit.');
  if (p.amount !== '' && (p.debit !== '' || p.credit !== ''))
    throw Error('Välj enbart belopp eller debet och kredit.');
  const bank = S.bank;
  const rows = await previewBank(bank.raw, p);
  if (S.bank !== bank) return;
  Object.assign(bank, { cols: p, rows });
  render();
};
actions.approveImport = async () => {
  let rows = S.bank.rows.filter((x) => !x.duplicate);
  if (!rows.length) throw Error('Alla rader finns redan.');
  let fingerprint = await hashBytes(new TextEncoder().encode(rows.map((x) => x.fingerprint).join()));
  await finance('import', { rows, name: S.bank.name, fingerprint }, fingerprint);
  S.bank = null;
  await reloadView();
};
actions.batch = () => {
  let list = proposals().filter((x) => within(x.b));
  if (!list.length)
    return dialog(
      'Matcha alla',
      empty('Inga entydiga träffar. Matcha belopp och saknade underlag manuellt.'),
    );
  dialog(
    'Entydiga förslag',
    formBox(
      'batch',
      empty('Samma belopp och valuta, närliggande datum samt referens, motpart eller utbetalning.') +
        list
          .map(
            ({ b, t }) =>
              `<label><input type="checkbox" name="${b.id}" value="${t.kind}/${t.id}/${Math.abs(b.amount)}" checked> ${esc(b.reference)} · ${money(b.amount)} → ${esc(t.party)} ${esc(t.ref)}</label>`,
          )
          .join(''),
      'Godkänn markerade',
    ),
  );
};
forms.batch = (p, f) =>
  commit(
    'match',
    {
      rows: Object.entries(p).map(([bank, s]) => {
        let [kind, target, amount] = s.split('/');
        return { bank, kind, target, amount };
      }),
    },
    requestId(f),
  );
actions.dismiss = (id, el) => commit('dismiss', { id }, requestId(el));
actions.match = (id) => {
  let b = findRow('bank_rows', id),
    opts = targets()
      .filter(
        (t) => t.amount * b.amount > 0 && (t.kind !== 'payout' || (t.amount === b.amount && !b.allocated)),
      )
      .map((t) => [
        t.kind + '/' + t.id,
        t.party +
          ' · ' +
          (t.ref || '') +
          ' · ' +
          money(t.amount) +
          (t.kind === 'payout' ? ' · ' + t.day : ''),
      ]);
  dialog(
    'Matcha eller delmatcha',
    opts.length
      ? formBox(
          'match',
          select('target', 'Underlag eller verifikation', [['', 'Välj underlag'], ...opts], '') +
            amount('amount', 'Belopp', (Math.abs(b.amount) - b.allocated) / 100),
          'Godkänn',
          id,
        )
      : empty('Registrera underlag eller verifikation först.'),
  );
};
forms.match = (p, f) => {
  let [kind, target] = p.target.split('/');
  return commit(
    'match',
    { rows: [{ kind, target, bank: f.dataset.id, amount: ore(p.amount) }] },
    requestId(f),
  );
};
async function base64(file) {
  return new Promise((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(',')[1]);
    reader.onerror = no;
    reader.readAsDataURL(file);
  });
}
