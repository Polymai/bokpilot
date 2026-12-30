function agentSummary(run) {
  const r = run.result;
  if (!r.missing.length) return '';
  if (!r.agent)
    return row(
      empty('Rapporten är sparad. AI-prioriteringen saknas.'),
      btn('reviewPeriod', 'Försök igen med AI', run.id),
    );
  return (
    '<div class="agent-plan"><h3>Börja här</h3>' +
    r.agent.priorities
      .map(({ action, rows }, n) => {
        const items = rows.map((index) => r.missing[index]).filter(Boolean);
        return (
          '<details><summary>' +
          (n + 1) +
          '. ' +
          esc(action) +
          ' · ' +
          items.length +
          ' st</summary>' +
          table(
            ['Datum', 'Referens', ''],
            items.map(([path, day, ref]) => [esc(day), esc(ref), link(path, 'Öppna')]),
          ) +
          '</details>'
        );
      })
      .join('') +
    '<small>AI-prioritering · ' +
    r.agent.trace.length +
    ' verktygsanrop · Bokföringen är oförändrad av granskningen.</small></div>'
  );
}
actions.reviewPeriod = async (id) => {
  const w = S.w;
  const agent = await edge('period-agent', { id });
  if (S.w !== w) return;
  const report = findRow('analyses', id);
  if (report) report.result.agent = agent;
  render();
};
function periodReport(run) {
  const r = run.result;
  const posted = r.done.filter((x) => x.id && x.kind !== 'voucher');
  const matched = r.done.filter((x) => !['stripe', 'document'].includes(x.kind));
  const pending = r.done.filter((x) => !x.id);
  const title =
    'Rapport från körningen ' + new Date(run.created_at).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });
  return panel(
    title,
    '<p>' +
      esc(r.start_day) +
      ' – ' +
      esc(r.end_day) +
      ' · ' +
      'Vid start · ' + (r.stripe || showStripe() ? 'Stripe '+r.stripe+' · ' : '') + 'Bank ' + r.bank + ' · Underlag ' + r.documents + '</p>' +
      '<div class="run-stats">' +
      [
        ['Nya verifikationer', posted.length],
        ['Bankmatchningar', matched.length],
        ['Att utreda', r.missing.length],
      ]
        .map(([label, n]) => '<div><strong>' + n + '</strong><span>' + label + '</span></div>')
        .join('') +
      '</div>' +
      (pending.length
        ? '<p>' + pending.length + ' fakturor registrerade i väntan på betalning enligt kontantmetoden.</p>'
        : '') +
      agentSummary(run) +
      '<h3>Det här återstår</h3><small>Vid körningstillfället. Checklistan ovan visar aktuellt läge.</small>' +
      table(
        ['Datum', 'Referens', 'Orsak', ''],
        r.missing.map(([path, day, ref, reason]) => {
          const doc = path.startsWith('review/') && findRow('documents', path.slice(7));
          const issue = doc?.status === 'pending' && selfBillingIssue(doc, suggestion(doc.id));
          return [esc(day), esc(ref), esc(issue || reason), link(path, 'Öppna')];
        }),
        'Inga avvikelser hittades i kontrollerade poster.',
      ) +
      (r.done.length
        ? '<details class="run-done"><summary>Konteringar och matchningar · ' +
          r.done.length +
          '</summary>' +
          table(
            ['Datum', 'Underlag', 'Konto och belopp', 'Verifikation'],
            r.done.map((x) => {
              const v = x.id && findRow('vouchers', x.id);
              return [
                esc(x.day),
                esc(x.ref),
                v
                  ? journal(v.id)
                      .map((l) => esc(l.account) + ' · ' + money(l.amount))
                      .join('<br>')
                  : 'Inväntar betalning',
                v
                  ? link('accounting/' + v.id, v.series + v.number)
                  : x.doc
                    ? link('review/' + x.doc, 'Underlag')
                    : '–',
              ];
            }),
          ) +
          '</details>'
        : ''),
  );
}
function periodAutomation() {
  const [from, to] = period(),
    con = data('connections')[0];
  const reports = data('analyses')
    .filter(
      (a) =>
        a.model === 'bokpilot-rules-v1' &&
        a.result.intent === 'period-run' &&
        a.result.start_day === from &&
        a.result.end_day === to,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const selected = reports.find((a) => a.id === S.param) || reports[0];
  const sync = usesPayment('stripe') && admin() && con && con.key_mode !== 'test';
  const bankCount = data('bank_rows').filter(within).length;
  return (
    panel(
      'Kontera och stäm av',
      openingReportNote() + '<p><strong>' +
        esc(company().name) +
        '</strong> · ' +
        from +
        ' – ' +
        to +
        '</p>' +
        '<p>Bokpilot matchar bankrader och konterar styrkta inköp'+
          (showStripe()?', entydiga Stripe-betalningar och avgifter':'')+
          (showPartner('benifex')?' samt kontrollerade självfakturor från Benifex':'')+'. Oklara poster lämnas öppna.</p>' +
        (manualPayments().length?'<p>Ladda upp underlag för '+esc(manualPayments().map(k=>paymentKinds[k][0]).join(', '))+' före körningen. De hämtas inte automatiskt.</p>':'')+
        (showPartner('epassi')?'<p>Epassi kontrolleras mot uppladdade rapporter.</p>':'')+
        (bankCount
          ? ''
          : empty(
              'Inga bankrader för perioden. Importera ett kontoutdrag för att kunna matcha insättningar och betalningar.',
            )) +
        (sync
          ? '<p>Stripe synkroniseras före bokföring.</p>'
          : '<p>Körningen använder redan importerade uppgifter. Testtransaktioner bokförs inte.</p>') +
        '<p>AI-ekonomen får bara antal och kategorier. Den går igenom öppna grupper och prioriterar upp till tre nästa steg.</p>' +
        row(
          btn('runPeriod', 'Starta kontering', from + '/' + to, 'primary'),
          link('bank', 'Importera kontoutdrag'),
          showStripe()?link('stripe', 'Öppna Stripe'):'',
          link('in', salesLabel()),
        ) +
        (reports.length > 1
          ? '<details class="run-done"><summary>Tidigare körningar för perioden</summary>' +
            reports
              .map((a) =>
                row(
                  link('assistant/' + a.id, new Date(a.created_at).toLocaleString('sv-SE')),
                  esc(a.result.missing.length) + ' att utreda',
                ),
              )
              .join('') +
            '</details>'
          : ''),
    ) + (selected ? periodReport(selected) : '')
  );
}
actions.runPeriod = async (range, el) => {
  const w = S.w,
    [from, to] = period(),
    con = data('connections')[0],
    signal = S.busy.signal;
  if (!book() || range !== from + '/' + to) throw Error('Kontrollera behörighet och vald period.');
  if (usesPayment('stripe') && admin() && con && con.key_mode !== 'test') {
    $('#busy strong').textContent = 'Hämtar Stripe-underlag…';
    await edge('stripe-import', { from: plusDays(from, -1), to, connection_id: con.id });
  }
  signal.throwIfAborted();
  if (w !== S.w || period().join('/') !== range || S.page !== 'assistant') return;
  $('#busy strong').textContent = 'Konterar och stämmer av perioden…';
  const run = await finance('run-period', { from, to }, requestId(el));
  if (w !== S.w) return;
  await refresh();
  if (w !== S.w) return;
  const current = findRow('analyses', run.id);
  if (current?.result?.missing?.length && !current.result.agent && !signal.aborted) {
    $('#busy strong').textContent = 'Bokföringen är sparad. AI-ekonomen prioriterar avvikelser…';
    try {
      current.result.agent = await edge('period-agent', { id: run.id });
    } catch {
      /* The report stays available with an independent retry button. */
    }
  }
  if (w !== S.w || signal.aborted) return;
  if (S.page === 'assistant' && period().join('/') === range) go('assistant/' + run.id);
  render();
  if (S.page !== 'assistant') notify('Periodkörningen är klar. Rapporten finns hos AI-ekonomen.');
};
views.assistant = () => {
  if (!write())
    return panel(
      'Kontroller',
      controls()
        .map(([path, label, name]) => row(link(path, label), esc(name)))
        .join('') || empty('Inga öppna kontroller för perioden.'),
    );
  if(book() && S.param==='sie')return sieReportPanel(true)||empty('Inga SIE-rapporter för '+S.year+'.');
  let answers = data('analyses')
    .filter((x) => !x.document_id && x.model !== 'bokpilot-rules-v1')
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    (pastBook(S.year-1)?pastLookup(S.year-1):'')+
    (sieReports().length?row(link('assistant/sie','SIE-rapporter för '+S.year,'ClipboardCheck','button')):'')+
    (book() ? (S.param === 'period' ? periodAutomation() + periodChecklist() : periodChecklist() + periodAutomation()) : '') +
    panel(
      'Vad vill du ha hjälp med?',
      formBox(
        'assistant',
        '<label>Din fråga<textarea name="question" required maxlength="2500" placeholder="Skapa en faktura till Andersson AB för 40 timmars arbete à 1 200 kronor plus moms."></textarea></label>',
        'Fråga AI-ekonomen',
      ) +
        row(
          ...[
            'Hur mycket moms ska jag betala?',
            'Kontrollera vad som saknas i december månads bokföring.',
            ...(showStripe()?['Importera och stäm av alla Stripe-transaktioner.']:[]),
          ].map((x) => btn('example', x, x, 'quiet')),
        ),
    ) +
    answers
      .map(({ result: r, created_at, id }, i) =>
        panel(
          created_at.slice(0, 10),
          `<p>${esc(r.answer)}</p><p>${esc(r.warning)}</p>` +
            (r.intent === 'invoice'
              ? `<h3>${esc(r.party)} · ${esc(r.qty)} × ${money(ore(r.price))} exkl. moms</h3>` +
                (write() && !i ? btn('aiDraft', 'Granska utkast', id, 'primary') : '')
              : r.intent === 'stripe'
                ? link('stripe', 'Granska importperiod')
                : r.intent === 'vat'
                  ? btn('answerVat', 'Momsrapport · ' + money(r.vat_total), id)
                  : link('reports', 'Öppna rapporter')) +
            (book() && r.checklist && r.intent === 'controls' ? btn('answerChecks','Visa periodens checklista',id) : '') +
            (r.controls || []).map(([path, label, name]) => row(link(path, label), esc(name))).join(''),
        ),
      )
      .join('')
  );
};
actions.answerVat = (id) => openAnswerPeriod(id,'reports/vat');
actions.answerChecks = (id) => openAnswerPeriod(id,'assistant');
async function openAnswerPeriod(id,path) {
  const w = S.w;
  let { start_day, end_day } = findRow('analyses', id).result;
  S.year = +start_day.slice(0, 4);
  S.month = start_day.slice(5, 7) === end_day.slice(5, 7) ? start_day.slice(5, 7) : '';
  await loadReport();
  if (S.w !== w) return;
  go(path);
  window.scrollTo(0,0);
}
actions.example = (q) => {
  $('textarea').value = q;
  $('textarea').focus();
  delete $('textarea').form.dataset.key;
};
forms.assistant = async (p, f) => {
  await edge('assistant', { ...p, period: period() }, requestId(f));
  await reloadView();
};
actions.aiDraft = (id) => {
  let r = findRow('analyses', id).result,
    c = data('contacts').find((x) => x.kind === 'customer' && x.name.toLowerCase() === r.party.toLowerCase());
  let line = lineTotal({
    name: r.description,
    qty: r.qty,
    unit: r.unit,
    price: ore(r.price),
    discount: 0,
    vat: r.vat,
  });
  openEditor({ customer: c, customer_id: c?.id, lines: [line], total: line.net + line.tax });
};
