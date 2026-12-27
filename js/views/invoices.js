async function archiveInvoice({ id }) {
  try {
    await edge('invoice-pdf', { id });
    await refresh();
  } catch {
    notify('Dokumentet är utfärdat. Välj Ladda ner PDF för att försöka arkivera på nytt.', true);
  }
}
function invoiceDetail(x) {
  const history = textHistory(x.id), draft = x.status === 'draft',
    schedule = data('schedules').find((s) => s.invoice_id === x.id);
  return (
    row(
      link('invoices', 'Till listan', 'ArrowLeft'),
      badge(statusText(x)),
      draft && write() ? link('editor/' + x.id, 'Redigera', 'Pencil', 'button') : '',
      x.kind === 'invoice' && write() ? btn('duplicateInvoice','Duplicera',x.id) : '',
      x.kind === 'invoice' && ['issued','paid','partial'].includes(x.status) && book()
        ? btn('correctInvoice','Korrigera faktura',x.id,'','Pencil') : '',
      draft && book() ? btn('issue', 'Utfärda', x.id, 'primary') : '',
      draft && write() ? btn('previewInvoice', 'Förhandsgranska PDF', x.id, '', 'Eye') : '',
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
    (draft ? '' : `<div class="row invoice-actions" data-print-title="${esc(invoiceFilename(x))}" role="group" aria-label="Dokumentåtgärder">
      ${btn('print', 'Skriv ut', '', '', 'Printer')}
      ${btn('pdf', 'Ladda ner PDF', x.id, 'primary', 'Download')}
      ${write() ? btn('email', 'Skicka via e-post', x.id, '', 'Mail') : ''}
    </div>`) +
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
          correctionHistory(x,history) +
          (schedule?.active ? '<p>Nästa utkast ' + schedule.next_day + '</p>' : ''),
      ),
    )
  );
}
views.invoices = () => {
  let x = findRow('invoices', S.param);
  if (x) return invoiceDetail(x);
  const correction = findRow('invoice_corrections',S.param);
  if (correction) return correctionDetail(correction);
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
          ) + (i.status==='draft' && write() ? ' ' + link('editor/' + i.id,'Redigera','Pencil','button quiet') : '') +
            (textHistory(i.id).length ? ' ' + badge('Texträttelse') : ''),
          esc(i.customer.name),
          i.day,
          i.due,
          badge(statusText(i)),
          numberCell((i.kind === 'credit' ? -1 : 1) * i.total),
          numberCell(openInvoices().includes(i) ? i.total - i.paid : 0),
        ]),
        'Inga dokument i urvalet.',
      ),
      write() ? link('editor', 'Ny faktura eller offert', 'Plus', 'button primary') : '',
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
  confirmAction('Utfärda dokument', i.customer.name + ' · ' + money(i.total) + ' · Uppgifterna låses. Inget skickas automatiskt. Du kan sedan ladda ner PDF-filen eller skicka den via e-post.', () =>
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
const invoiceFilename = (x) => documentName(x) + '-' + String(x.number || 'UTKAST').replace(/[^\w.-]/g, '_');
const documentName = (x) => ({ invoice: 'Faktura', quote: 'Offert', credit: 'Kreditfaktura' })[x.kind];
actions.previewInvoice = async (id, el) => {
  if (el.form && !el.form.reportValidity()) return;
  const source = el.form ? readInvoice(el.form) : findRow('invoices', id);
  if (!source || (source.status && source.status !== 'draft')) throw Error('Välj ett utkast.');
  const { kind, day, due, service_day, memo, customer_id, lines, total } = source;
  const result = await edge('invoice-preview', {
    draft: { kind, day, due, service_day, memo, customer_id, lines, total },
  });
  const bytes = Uint8Array.from(atob(result.pdf), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const name = invoiceFilename({ kind }) + '.pdf';
  const preview = navigator.pdfViewerEnabled
    ? `<iframe class="invoice-preview" title="Utkast som PDF" src="${url}"></iframe>`
    : `<div class="invoice-preview"><p>Webbläsaren kan inte visa PDF direkt. Ladda ner utkastet för att se sidindelningen.</p>
        ${invoicePaper({ ...source, seller: company(), customer: findRow('contacts', customer_id), number: null })}</div>`;
  dialog(
    'Förhandsgranska PDF',
    `<div class="row spread"><strong>UTKAST · Ej utfärdat</strong>
      <a class="button" href="${url}" download="${esc(name)}">${icon('Download')}Ladda ner utkast</a></div>
      ${preview}`,
  );
  const modal = $('#modal');
  modal.addEventListener('close', () => {
    modal.querySelector('.invoice-preview')?.remove();
    URL.revokeObjectURL(url);
  }, { once: true });
};
actions.pdf = async (id) => {
  const x = findRow('invoices', id);
  if (!x || x.status === 'draft') throw Error('Välj ett utfärdat dokument.');
  const { url } = await edge('invoice-pdf', { id });
  const response = await fetch(url, {
    signal: AbortSignal.any([S.controller.signal, S.busy.signal]),
    cache: 'no-store',
  });
  if (!response.ok) throw Error('Kunde inte hämta PDF-filen. Försök igen.');
  const blob = await response.blob();
  if (await blob.slice(0, 5).text() !== '%PDF-') throw Error('Dokumentet är inte en giltig PDF.');
  const link = document.createElement('a');
  link.download = invoiceFilename(x) + '.pdf';
  link.href = URL.createObjectURL(blob);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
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
