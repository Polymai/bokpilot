const categories = {
  in: 'Kundfaktura',
  sales: 'Försäljningsunderlag',
  supplier: 'Leverantörsfaktura',
  out: 'Kvitto',
  receipts: 'Privat utlägg',
  invoice: 'Utfärdad PDF',
};
const proposalTypes = {
  incoming: 'Kundfaktura',
  sale: 'Försäljning',
  supplier: 'Leverantörsfaktura',
  receipt: 'Företagsbetalt kvitto',
  private: 'Privat utlägg',
  settlement: 'Försäljningsrapport',
  unknown: 'Okänd typ',
};
const suggestion = (id) => data('analyses').find((a) => a.document_id === id)?.result;
const expenseKinds = [
  ['out', 'Kvitto · företaget betalade'],
  ['receipts', 'Privat utlägg · jag betalade själv'],
  ['supplier', 'Leverantörsfaktura'],
];
const archiveCategory = (doc, bill) =>
  ({ private: 'receipts', supplier: 'supplier', receipt: 'out', incoming: 'in', sale: 'sales' })[
    bill?.kind
  ] || doc.category;
function pendingDocuments(docs) {
  const waiting = docs.filter((d) => d.status === 'pending' && suggestion(d.id));
  if (!waiting.length) return '';
  const summaries = waiting.filter((d) => !d.settlement_spec && selfBillingSummary(d, suggestion(d.id)));
  return panel(
    'Sparat i arkivet',
    '<p>' + waiting.length + ' analyserade underlag väntar på behandling. Du kan fortsätta ladda upp fler.</p>' +
    (summaries.length
      ? '<p>För självfakturor behövs även specifikationen med köpare och exakt moms.</p>' +
        summaries.map((d) => link('review/' + d.id, 'Komplettera med Excel · ' + (suggestion(d.id).reference || d.name))).join('')
      : '') +
    (book() ? link('assistant/period', 'Till periodkörningen', 'ArrowRight', 'button') : ''),
  );
}
function documentsView() {
  const byDocument = new Map(data('bills').map((b) => [b.document_id, b]));
  const archiveType = (doc) => archiveCategory(doc, byDocument.get(doc.id));
  const group =
      S.page === 'in'
        ? ['in', 'sales']
        : S.page === 'out'
          ? ['out', 'supplier', 'receipts']
          : Object.keys(categories),
    docs = data('documents')
      .filter((x) => group.includes(x.category) && activeDocument(x))
      .sort((a, b) => b.day.localeCompare(a.day));
  const bills = data('bills').filter((x) =>
    S.page === 'in'
      ? x.kind === 'incoming'
      : S.page === 'out'
        ? ['supplier', 'private'].includes(x.kind)
        : true,
  );
  const partners = S.page === 'in';
  return (
    (write()
      ? panel(
          partners ? 'Ladda upp rapporter' : S.page === 'out' ? 'Kvitton och privata utlägg' : 'Ladda upp underlag',
          partners ? '<p>Se vad ni sålt, vilka avgifter som dragits och hur mycket som kommit in på banken.</p>' + formBox('upload','<input type="hidden" name="category" value="sales">' + partnerDrop(),
            'Ladda upp och analysera') + partnerReceipt() :
          (S.page === 'out'
              ? '<p>Fotografera eller ladda upp ett kvitto per fil. Välj vem som betalade. Privata utlägg sparas separat så att du kan följa vad som återstår att ersätta.</p>'
              : '') +
            formBox(
              'upload',
              select('category', 'Vad gäller underlagen?', [
                    ['', 'Välj för alla filer i uppladdningen'],
                    ...(S.page === 'documents' ? [['sales', 'Försäljning eller utbetalningsrapport']] : []),
                    ...expenseKinds,
                  ]) +
                grid(
                  field(
                    'files',
                    'Välj filer',
                    '',
                    'file',
                    'accept="image/jpeg,image/png,application/pdf" multiple',
                  ),
                  field(
                    'camera',
                    'Fotografera underlag',
                    '',
                    'file',
                    'accept="image/jpeg,image/png" capture="environment"',
                  ),
                ) +
                '<p>Varje ny PDF, JPG eller PNG skickas till OpenAI för analys. Uppladdningen bokför ingenting. Granska själv eller starta kontering hos AI-ekonomen. Max 15 MB per fil.</p>',
              'Ladda upp och analysera',
            ),
          partners && book() ? link('assistant/period','Öppna AI-ekonomen','ArrowUpRight') : '',
        )
      : '') +
    (partners ? partnerSummary(docs) : '') +
    pendingDocuments(docs) +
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
                ((!f.kind || archiveType(x) === f.kind) &&
                  (!f.from || x.day >= f.from) &&
                  (!f.to || x.day <= f.to) &&
                  (!f.status || x.status === f.status) &&
                  (x.name + ' ' + (x.party || suggestion(x.id)?.party || ''))
                    .toLowerCase()
                    .includes(f.party.toLowerCase()))
              );
            })
            .map((x) => [
              link(x.invoice_id ? 'invoices/' + x.invoice_id : 'review/' + x.id, x.name),
              x.day,
              esc(
                archiveType(x) === 'sales' && x.status === 'pending'
                  ? proposalTypes[suggestion(x.id)?.kind] || categories.sales
                  : categories[archiveType(x)],
              ),
              esc(x.party || externalParty(suggestion(x.id)?.party)),
              badge(
                x.status === 'pending'
                  ? suggestion(x.id)
                    ? x.settlement_spec ? 'Specifikation kontrollerad' : selfBillingSummary(x, suggestion(x.id)) ? 'Specifikation behövs' : 'Analyserat'
                    : 'Tolkning saknas'
                  : 'Klar',
              ),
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
            ['Typ', 'Motpart', 'Förfallodag', 'Totalt', 'Kvar', ''],
            bills.map((x) => [
              esc(proposalTypes[x.kind]),
              link(
                'review/' + x.document_id,
                x.party + (x.kind === 'private' && x.fx?.original?.payer ? ' · ' + x.fx.original.payer : ''),
              ),
              x.due,
              numberCell(x.total),
              numberCell(x.total - x.paid),
              book() && x.paid < x.total
                ? btn('pay', x.kind === 'private' ? 'Registrera ersättning' : 'Betala', 'bill/' + x.id)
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
  const selected = [...f.elements.files.files, ...f.elements.camera.files];
  const specs = selected.filter((file) => /\.xlsx$/i.test(file.name));
  const files = selected.filter((file) => !specs.includes(file));
  if (specs.length && (!book() || p.category !== 'sales' || S.page !== 'in'))
    throw Error('Excel-specifikationer kräver bokföringsbehörighet under Benifex & Epassi.');
  if (!selected.length) throw Error('Välj en fil först.');
  const partners = S.page === 'in';
  if (partners) S.partnerImport=null;
  const w = S.w,
    signal = S.busy.signal,
    seen = new Set(),
    skipped = [];
  let last,
    failed = 0, duplicates = 0;
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    if (S.w !== w) return;
    const progress = index + 1 + ' av ' + files.length;
    $('#busy strong').textContent = 'Laddar upp underlag ' + progress + '…';
    try {
      last = await upload(file, p.category);
    } catch (e) {
      if (files.length === 1) throw e;
      skipped.push(file.name);
      continue;
    }
    signal.throwIfAborted();
    if (S.w !== w) return;
    if (last.category || seen.has(last.id)) duplicates++;
    if (last.category && last.category !== p.category && partners) {
      skipped.push(file.name+' (finns redan som '+categories[last.category]+')');
      continue;
    }
    if (last.category && last.category !== p.category && files.length === 1)
      notify(
        'Filen finns redan som ' + categories[last.category] + '. Kontrollera det befintliga underlaget.',
        true,
      );
    if (last.status === 'approved' || seen.has(last.id) || suggestion(last.id)) continue;
    seen.add(last.id);
    $('#busy strong').textContent = 'Analyserar underlag ' + progress + '…';
    try {
      await edge('analyse', { id: last.id }, 'doc:' + last.id);
    } catch {
      signal.throwIfAborted();
      failed++;
    }
  }
  if (S.w !== w) return;
  await refresh();
  if (S.w !== w || signal.aborted) return;
  S.filter = null;
  if (partners) {
    const matched=await matchWorkbooks(specs,w,signal);
    if (!matched || S.w!==w || signal.aborted) return;
    S.partnerImport={workspace:w,title: (seen.size-failed)+' nya analyser · '+duplicates+' redan uppladdade · '+matched.saved+' nya specifikationer',
      messages:[...matched.notes,...skipped.map(name=>'Kontrollera filen · '+name),
        ...(failed ? [failed+' underlag saknar tolkning. Öppna dem i arkivet för att försöka igen.'] : [])]};
    render();
    if (S.page==='in') {
      notify(skipped.length || failed ? 'Några filer behöver kontrolleras.' : 'Klart. Inget har bokförts.',!!skipped.length || !!failed);
      $('.partner-receipt')?.scrollIntoView({block:'nearest'});
    }
    return;
  }
  render();
  if (files.length === 1) {
    const doc = findRow('documents', last.id);
    if (doc?.status === 'approved' || failed || !suggestion(last.id) || doc?.category !== p.category)
      go('review/' + last.id);
    else notify('Underlaget är sparat. Inget har bokförts.');
  }
  if (failed || skipped.length || files.length > 1)
    notify(
      [
        seen.size - failed + ' nya AI-förslag.',
        failed ? failed + ' saknar tolkning. Öppna underlaget för att försöka igen.' : '',
        skipped.length ? 'Uppladdningen misslyckades för ' + skipped.join(', ') : '',
      ].join(' '),
      !!failed || !!skipped.length,
    );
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
