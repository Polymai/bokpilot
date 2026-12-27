async function archiveInvoice({ id }) {
  try {
    await edge('invoice-pdf', { id });
    await refresh();
  } catch {
    notify('Dokumentet är utfärdat. Välj Ladda ner PDF för att försöka arkivera på nytt.', true);
  }
}
function invoiceDetail(x) {
  const history = textHistory(x.id), copy = invoiceCopy(x,history), draft = x.status === 'draft',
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
    (draft ? '' : `<div class="row invoice-actions" data-print-title="${esc(invoiceFilename(copy))}" role="group" aria-label="Dokumentåtgärder">
      ${btn('issuedPreview', 'Förhandsgranska PDF', x.id, '', 'Eye')}
      ${btn('print', 'Skriv ut', '', '', 'Printer')}
      ${btn('pdf', 'Ladda ner PDF', x.id, 'primary', 'Download')}
      ${write() ? btn('email', 'Skicka via e-post', x.id, '', 'Mail') : ''}
    </div>`) +
    grid(
      invoicePaper(copy),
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
const invoiceFilename = (x) => documentName(x) + '-' + String(x.number || 'UTKAST').replace(/[^\w.-]/g, '_') + (x.textRevision ? '-R' + x.textRevision : '');
const documentName = (x) => ({ invoice: 'Faktura', quote: 'Offert', credit: 'Kreditfaktura' })[x.kind];
actions.previewInvoice = async (id, el) => {
  if (el.form && !el.form.reportValidity()) return;
  const source = el.form ? readInvoice(el.form) : findRow('invoices', id);
  if (!source || (source.status && source.status !== 'draft')) throw Error('Välj ett utkast.');
  const { kind, day, due, service_day, memo, customer_id, lines, total } = source;
  const result = await edge('invoice-preview', {
    draft: { kind, day, due, service_day, memo, customer_id, lines, total },
  });
  showInvoicePdf(pdfBlob(result.pdf), { ...source, seller: company(), customer: findRow('contacts', customer_id), number: null });
};
const pdfBlob = pdf => new Blob([Uint8Array.from(atob(pdf), c => c.charCodeAt(0))], {type:'application/pdf'});
function showInvoicePdf(blob, copy) {
  const url = URL.createObjectURL(blob);
  const name = invoiceFilename(copy) + '.pdf', draft = !copy.number;
  const preview = navigator.pdfViewerEnabled
    ? `<iframe class="invoice-preview" title="${draft ? 'Utkast' : 'Faktura'} som PDF" src="${url}"></iframe>`
    : `<div class="invoice-preview"><p>Webbläsaren kan inte visa PDF direkt. Ladda ner filen för att se sidindelningen.</p>
        ${invoicePaper(copy)}</div>`;
  dialog('Förhandsgranska PDF',
    `<div class="row spread"><strong>${draft ? 'UTKAST · Ej utfärdat' : esc(name)}</strong>
      <a class="button" href="${url}" download="${esc(name)}">${icon('Download')}${draft ? 'Ladda ner utkast' : 'Ladda ner PDF'}</a></div>
      ${preview}`);
  const modal = $('#modal');
  modal.addEventListener('close', () => {
    modal.querySelector('.invoice-preview')?.remove();
    URL.revokeObjectURL(url);
  }, { once: true });
}
async function issuedPdf(id, preview) {
  const x = findRow('invoices', id);
  if (!x || x.status === 'draft') throw Error('Välj ett utfärdat dokument.');
  const copy = invoiceCopy(x), textRevision = copy.textRevision || 0;
  const result = await edge('invoice-pdf', { id, textRevision });
  if (!result.pdf || result.textRevision !== textRevision) throw Error('Kunde inte bekräfta PDF-versionen. Ladda om fakturan.');
  const blob = pdfBlob(result.pdf);
  if (await blob.slice(0, 5).text() !== '%PDF-') throw Error('Dokumentet är inte en giltig PDF.');
  if (preview) showInvoicePdf(blob, copy);
  else downloadInvoice(blob, invoiceFilename(copy));
}
actions.pdf = id => issuedPdf(id, false);
actions.issuedPreview = id => issuedPdf(id, true);
actions.originalPdf = async (id) => {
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
  downloadInvoice(blob, invoiceFilename(x) + '-Original');
};
function downloadInvoice(blob, name) {
  const link = document.createElement('a');
  link.download = name + '.pdf';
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
    const textRevision = invoiceCopy(i).textRevision || 0;
    confirmAction('Skicka ' + (a === 'remind' ? 'påminnelse' : 'dokument'), i.customer.email + (textRevision ? ' · Texträttelse ' + textRevision : ''), async () => {
      await edge('send-email', { id, kind: a, textRevision }, a + id + (a === 'remind' ? today() : ''));
      await reloadView();
    });
  };
