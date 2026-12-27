async function archiveInvoice({ id }) {
  try {
    await edge('invoice-pdf', { id });
    await refresh();
  } catch {
    notify('Dokumentet är utfärdat. Välj PDF för att försöka arkivera på nytt.', true);
  }
}
function invoiceDetail(x) {
  const draft = x.status === 'draft',
    schedule = data('schedules').find((s) => s.invoice_id === x.id);
  return (
    row(
      link('invoices', 'Till listan', 'ArrowLeft'),
      badge(statusText(x)),
      draft && write() ? link('editor/' + x.id, 'Redigera', 'Pencil', 'button') : '',
      draft && book() ? btn('issue', 'Utfärda', x.id, 'primary') : '',
      !draft ? btn('pdf', 'PDF', x.id, '', 'Download') : '',
      !draft && write() ? btn('email', 'Skicka e-post', x.id) : '',
      x.kind === 'quote' && write() ? btn('convert', 'Skapa faktura', x.id) : '',
      x.kind === 'invoice' && ['issued', 'partial'].includes(x.status) && book()
        ? row(
            btn('pay', 'Registrera betalning', 'invoice/' + x.id, 'primary'),
            btn('remind', 'Påminn', x.id),
            !x.paid ? btn('credit', 'Kreditera', x.id) : '',
          )
        : '',
      x.kind === 'invoice' && !draft && x.status !== 'credited' && write()
        ? btn('schedule', schedule?.active ? 'Pausa månadsvis' : 'Upprepa månadsvis', x.id)
        : '',
      schedule?.active && schedule.next_day <= today() && book()
        ? btn('repeat', 'Skapa nästa utkast', x.id)
        : '',
    ) +
    grid(
      invoicePaper(x),
      panel(
        'Historik',
        `<p>Betalt ${money(x.paid)}</p>${x.voucher_id ? link('accounting/' + x.voucher_id, 'Öppna verifikation') : ''}${x.original_id ? link('invoices/' + x.original_id, 'Ursprungsfaktura') : ''}` +
          data('settlements')
            .filter((s) => s.invoice_id === x.id)
            .map((s) => row(link('accounting/' + s.voucher_id, s.day), money(s.amount)))
            .join('') +
          data('deliveries')
            .filter((s) => s.invoice_id === x.id)
            .map((s) => `<p>${esc(s.recipient)} · ${esc(s.status)} · ${s.created_at.slice(0, 10)}</p>`)
            .join('') +
          (schedule?.active ? '<p>Nästa utkast ' + schedule.next_day + '</p>' : ''),
      ),
    )
  );
}
views.invoices = () => {
  let x = findRow('invoices', S.param);
  if (x) return invoiceDetail(x);
  const filter = S.param || 'all',
    rows = data('invoices')
      .filter((i) =>
        filter === 'open'
          ? openInvoices().includes(i)
          : filter === 'repeat'
            ? data('schedules').some((s) => s.active && s.invoice_id === i.id)
            : filter === 'quote'
              ? i.kind === 'quote'
              : true,
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    tabs(
      'invoices',
      { all: 'Alla', open: 'Kundreskontra', quote: 'Offerter', repeat: 'Återkommande' },
      filter,
    ) +
    panel(
      'Försäljning',
      table(
        ['Dokument', 'Kund', 'Datum', 'Förfaller', 'Status', 'Totalt', 'Kvar'],
        rows.map((i) => [
          link(
            'invoices/' + i.id,
            { quote: 'Offert', credit: 'Kredit', invoice: 'Faktura' }[i.kind] +
              ' ' +
              (i.number || '· utkast'),
          ),
          esc(i.customer.name),
          i.day,
          i.due,
          badge(statusText(i)),
          numberCell((i.kind === 'credit' ? -1 : 1) * i.total),
          numberCell(openInvoices().includes(i) ? i.total - i.paid : 0),
        ]),
        'Inga dokument i urvalet.',
      ),
      write() ? link('editor', 'Nytt dokument', 'Plus', 'button primary') : '',
    )
  );
};
actions.issue = (id) => {
  let i = findRow('invoices', id);
  if (!company().address || !company().vat_id || !company().pay_to)
    return dialog(
      'Komplettera företaget',
      empty('Adress, momsnummer och betalningsuppgifter krävs innan du utfärdar dokument.') +
        link('settings', 'Öppna inställningar'),
    );
  if (i.lines.some((l) => l.vat === 0) && !i.memo?.trim())
    throw Error('Ange grund för momsfrihet i villkoren.');
  confirmAction('Utfärda dokument', i.customer.name + ' · ' + money(i.total) + ' · Uppgifterna låses.', () =>
    commit('issue', { id, total: i.total, revision: i.revision }, 'issue:' + id, archiveInvoice),
  );
};
actions.credit = (id) =>
  confirmAction('Helkreditera', 'Skapa en kreditfaktura och återför bokningen?', () =>
    commit('credit', { id, day: today() }, 'credit:' + id, archiveInvoice),
  );
actions.convert = (id) => {
  const x = findRow('invoices', id);
  openEditor({
    kind: 'invoice',
    lines: x.lines,
    customer_id: x.customer_id,
    total: x.total,
    customer: x.customer,
  });
};
actions.schedule = (id, el) => commit('schedule', { id }, requestId(el));
actions.repeat = (id) => {
  const day = data('schedules').find((x) => x.invoice_id === id).next_day;
  return commit('repeat', { id, day }, id + day, (r) => go('editor/' + r.id));
};
actions.pay = (token) => {
  let [type, id] = token.split('/'),
    x = findRow(type === 'invoice' ? 'invoices' : 'bills', id);
  dialog(
    'Betalning via företagskonto',
    formBox(
      'pay',
      field('day', 'Betaldatum', today(), 'date') +
        amount('amount', 'Belopp i kronor', (x.total - x.paid) / 100),
      'Bokför betalning',
      token,
    ),
  );
};
forms.pay = (p, f) => {
  let [type, id] = f.dataset.id.split('/');
  return commit('pay', { ...p, id, type, amount: ore(p.amount) }, requestId(f));
};
actions.pdf = async (id) => {
  let r = await edge('invoice-pdf', { id });
  dialog(
    'Dokument',
    `<a class="button primary" href="${esc(r.url)}" target="_blank" rel="noopener">Öppna PDF</a>`,
  );
};
for (let a of ['email', 'remind'])
  actions[a] = (id) => {
    const i = findRow('invoices', id);
    if (!i.customer.email) throw Error('Kunden saknar e-postadress.');
    confirmAction('Skicka ' + (a === 'remind' ? 'påminnelse' : 'dokument'), i.customer.email, async () => {
      await edge('send-email', { id, kind: a }, a + id + (a === 'remind' ? today() : ''));
      await reloadView();
    });
  };
