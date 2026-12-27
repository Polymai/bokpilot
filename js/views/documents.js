const categories = {
  in: 'Kundfaktura',
  sales: 'Försäljningsunderlag',
  supplier: 'Leverantörsfaktura',
  out: 'Kvitto',
  receipts: 'Privat utlägg',
  invoice: 'Utfärdad PDF',
};
function documentsView() {
  const group =
      S.page === 'in'
        ? ['in', 'sales']
        : S.page === 'out'
          ? ['out', 'supplier', 'receipts']
          : Object.keys(categories),
    docs = data('documents')
      .filter((x) => group.includes(x.category))
      .sort((a, b) => b.day.localeCompare(a.day));
  const bills = data('bills').filter((x) =>
    S.page === 'in'
      ? x.kind === 'incoming'
      : S.page === 'out'
        ? ['supplier', 'private'].includes(x.kind)
        : true,
  );
  return (
    (write()
      ? panel(
          'Nytt underlag',
          formBox(
            'upload',
            grid(
              select(
                'category',
                'Typ',
                group.filter((k) => k !== 'invoice').map((k) => [k, categories[k]]),
              ),
              field(
                'files',
                'Välj filer',
                '',
                'file',
                'accept="image/jpeg,image/png,application/pdf" multiple',
              ),
              field('camera', 'Fotografera kvitto', '', 'file', 'accept="image/*" capture="environment"'),
              select('analysis', 'Tolkning', [
                ['yes', 'Tolka med AI'],
                ['no', 'Granska manuellt'],
              ]),
            ),
            'Ladda upp',
          ),
        )
      : '') +
    panel(
      'Arkiv',
      formBox(
        'docFilter',
        grid(
          field('from', 'Från', S.filter?.from, 'date', ''),
          field('to', 'Till', S.filter?.to, 'date', ''),
          select(
            'kind',
            'Kategori',
            [['', 'Alla'], ...group.map((k) => [k, categories[k]])],
            S.filter?.kind,
            '',
          ),
          select(
            'status',
            'Granskning',
            [
              ['', 'Alla'],
              ['pending', 'Att granska'],
              ['approved', 'Klar'],
            ],
            S.filter?.status,
            '',
          ),
        ) +
          field('party', 'Motpart eller filnamn', S.filter?.party, 'text', '') +
          row(submit('Filtrera'), btn('clearFilter', 'Rensa')),
      ) +
        table(
          ['Fil', 'Datum', 'Typ', 'Motpart', 'Status', ''],
          docs
            .filter((x) => {
              let f = S.filter;
              return (
                !f ||
                ((!f.kind || x.category === f.kind) &&
                  (!f.from || x.day >= f.from) &&
                  (!f.to || x.day <= f.to) &&
                  (!f.status || x.status === f.status) &&
                  (x.name + ' ' + (x.party || '')).toLowerCase().includes(f.party.toLowerCase()))
              );
            })
            .map((x) => [
              link(x.invoice_id ? 'invoices/' + x.invoice_id : 'review/' + x.id, x.name),
              x.day,
              esc(categories[x.category]),
              esc(x.party),
              badge(x.status === 'pending' ? 'Att granska' : 'Klar'),
              row(
                btn('original', 'Original', x.id),
                x.voucher_id ? link('accounting/' + x.voucher_id, 'Verifikation') : '',
              ),
            ]),
          'Inga uppladdade underlag.',
        ),
    ) +
    (bills.length
      ? panel(
          'Reskontra och utlägg',
          table(
            ['Motpart', 'Förfallodag', 'Totalt', 'Kvar', ''],
            bills.map((x) => [
              link('review/' + x.document_id, x.party),
              x.due,
              numberCell(x.total),
              numberCell(x.total - x.paid),
              book() && x.paid < x.total
                ? btn('pay', 'Betala', 'bill/' + x.id)
                : badge(x.paid === x.total ? 'Betald' : 'Öppen'),
            ]),
          ),
        )
      : '')
  );
}
forms.docFilter = (p) => {
  S.filter = p;
  render();
};
actions.clearFilter = () => {
  S.filter = null;
  render();
};
views.documents = views.in = views.out = documentsView;
forms.upload = async (p, f) => {
  const files = [...f.elements.files.files, ...f.elements.camera.files];
  if (!files.length) throw Error('Välj en fil först.');
  let last,
    failed = 0;
  for (let file of files) {
    last = await upload(file, p.category);
    if (last.status === 'approved') continue;
    if (p.analysis === 'yes')
      try {
        await edge('analyse', { id: last.id }, 'doc:' + last.id);
      } catch {
        failed++;
      }
  }
  await refresh();
  render();
  if (files.length === 1) go('review/' + last.id);
  if (failed) notify('Tolkning saknas för ' + failed + ' filer. Granska manuellt eller försök igen.', true);
};
actions.original = async (id) => {
  let doc = findRow('documents', id),
    url = await signed(doc.path);
  dialog(doc.name, media(doc, url));
};
function media(doc, url) {
  return (
    `<a href="${esc(url)}" target="_blank" rel="noopener">Öppna i ny flik</a>` +
    (doc.mime === 'application/pdf'
      ? `<iframe title="Original" src="${esc(url)}"></iframe>`
      : `<img alt="Original" src="${esc(url)}">`)
  );
}
