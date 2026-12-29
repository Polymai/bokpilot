// The same read-only check runs on the server after posting. Each row has one status per check.
const checkFlows = [
  ['Försäljning', [
    ['benifex','Benifex','in','Ladda upp sammanställningarna tillsammans med Excel-filerna. Bokpilot kopplar ihop dem via omgångsnumret.'],
    ['epassi','Epassi','in','Ladda upp rapporten från Epassi som PDF eller bild. Jämför försäljning, avgifter och nettoutbetalning.'],
    ['sales','Övriga försäljningsunderlag','in','Här finns även underlag där plattformen inte går att identifiera. Öppna originalet för att komplettera.'],
  ]],
  ['Stripe', [
    ['stripe','Betalningar och avgifter','stripe/transactions','Alla Stripe-händelser utom utbetalningar, även återbetalningar och justeringar. Kontrollera de som saknar verifikation.'],
    ['stripeInvoices','Betalda fakturor','stripe/invoices','Varje betald faktura med positivt belopp ska vara kopplad till en betalning i Stripe.'],
    ['payouts','Utbetalningar','stripe/payouts','Stäm av utbetalningens netto mot en bankinsättning. Försäljningen ska inte registreras igen.'],
  ]],
  ['Kostnader', [
    ['private','Privata utlägg','out','Välj Privat utlägg när du betalat med egna pengar. Följ ersättningen separat från själva köpet.'],
    ['expenses','Företagets inköp','out','Ladda upp kvitton och leverantörsfakturor. Matchningen av bokförda bankuttag visas under Bank.'],
  ]],
  ['Bank och bokföring', [
    ['bank','Banktransaktioner','bank','Importera kontoutdraget. Varje insättning och uttag ska vara helt matchat, även om ett förslag avvisats.'],
    ['ledger','Verifikationer på 1930','bank','Kontroll åt andra hållet. Matcha en befintlig bankverifikation mot utdraget utan att bokföra den igen.'],
    ['attachments','Manuella verifikationer','accounting','Öppna verifikationen för att kontrollera om en bilaga saknas.'],
  ]],
];
const checkLabels = {
  no_analysis:'Tolkning saknas', unposted:'Ej konterat', settlement:'Kontrollera rapporten', missing_source:'Rapport saknas',
  reimburse:'Kvar att ersätta', awaiting:'Väntar på betalning', overdue:'Förfallen',
  partial:'Delvis matchad', dismissed:'Avvisat förslag', unmatched:'Saknar matchning',
  no_charge:'Betalning saknas', ambiguous:'Flera betalningar', no_bank:'Saknar bankmatchning',
  no_file:'Bilaga saknas', ok:'Klar',
};
function checkLine(item, index) {
  const {kind, id, day, state, flow} = item;
  if (kind === 'source') return '<li><div><strong>'+esc(partnerNames[flow])+' · '+esc(day.slice(0,7))+
    '</strong><small>Ingen rapport hittad för bevakad månad</small></div>'+link('in','Ladda upp')+'</li>';
  const r = index[kind].get(id);
  if (!r) return empty('Posten har ändrats. Uppdatera kontrollerna.');
  let label, action, amount = '';
  if (kind === 'doc') {
    const bill = index.bill.get(id), ai = index.ai.get(id);
    label = bill ? bill.party + ' · ' + (bill.reference || r.name) : r.name;
    if (bill) amount = money(bill.total - bill.paid || bill.total);
    else if (ai?.currency === 'SEK' && Number.isFinite(ai.total)) amount = money(Math.round(ai.total * 100));
    action = link('review/' + id, state === 'ok' ? 'Visa' : 'Öppna');
    if (bill && state === 'reimburse') action += link('out','Till ersättningar');
  } else if (kind === 'bank') {
    const suggestion = savedBankHint(r);
    label = r.reference + (suggestion ? ' · ' + suggestion.h.provider + (suggestion.h.source_period ? ' · ' + suggestion.h.source_period : '') : '');
    amount = money(Math.sign(r.amount) * (Math.abs(r.amount) - r.allocated || Math.abs(r.amount)));
    action = state === 'ok' ? link('bank','Visa bank') : suggestion ? link('bank/' + id, suggestion.warning ? 'Utred avvikelse' : 'Visa förslag') : btn('match','Matcha',id,'quiet');
  } else if (kind === 'stripeInvoice') {
    label = r.number || r.external_id;
    amount = money(r.paid,r.currency);
    action = btn('stripeOriginal','Visa faktura',id,'quiet');
  } else if (kind === 'stripe') {
    label = r.reference || r.external_id;
    amount = money(flow === 'payouts' ? -r.net : r.net,r.currency);
    action = flow === 'payouts' ? btn('stripeGroup','Visa avräkning',id,'quiet') :
      r.voucher_id ? link('accounting/' + r.voucher_id,'Verifikation') :
      r.currency === 'sek' ? btn('stripeReview','Granska',id,'quiet') : link('stripe/transactions','Öppna Stripe');
  } else {
    label = r.series + r.number + ' · ' + r.title;
    action = link('accounting/' + id,'Verifikation');
  }
  return '<li><div><strong>' + esc(label) + '</strong><small>' +
    esc([day, checkLabels[state], amount].filter(Boolean).join(' · ')) +
    '</small></div><div class="row">' + action + '</div></li>';
}
function currentPeriodChecks() {
  const c = S.checks;
  return book() && c?.workspace === S.w && c.range === period().join('/') && Array.isArray(c.rows)
    ? c.rows : null;
}
function periodChecklist(compact = false) {
  if (!book()) return '';
  const items = currentPeriodChecks();
  const refresh = btn('refreshChecks','Uppdatera','','quiet');
  if (!items)
    return panel('Periodens checklista', empty('Kontrollerna kunde inte hämtas. Försök igen.'), refresh);
  const open = items.filter(x => x.state !== 'ok');
  // Keep every real control, including unexpected channels and previously monitored months.
  const relevant=key=>items.some(x=>x.flow===key) ||
    (['benifex','epassi'].includes(key)?showPartner(key):
      ['stripe','stripeInvoices','payouts'].includes(key)?showStripe():true);
  const groups=checkFlows.map(([heading,rows])=>[heading,rows.filter(([key])=>relevant(key))]).filter(([,rows])=>rows.length);
  const metrics = [
    ['Bankrader att matcha', open.filter(x => x.flow === 'bank').length, 'bank'],
    ['Underlag att kontera', open.filter(x => x.kind === 'doc' && ['no_analysis','unposted','settlement'].includes(x.state)).length, 'documents'],
    ['Stripe-poster att kontera', open.filter(x => x.flow === 'stripe').length, 'stripe'],
    ['Utlägg att ersätta', open.filter(x => x.state === 'reimburse').length, 'private'],
  ];
  const stats = '<div class="check-stats">' + metrics.filter(([, ,key])=>relevant(key)).map(([label,count,key]) =>
    '<a href="#tasks/' + key + '"><strong>' + count + '</strong>' + label + '</a>').join('') + '</div>';
  if (compact) return panel('Periodens checklista',stats +
    '<small>' + (items.some(x=>x.flow==='bank') ? 'Status för registrerade poster. ' : 'Kontoutdrag saknas för perioden. ') +
    (open.length === 1 ? '1 öppen post totalt.' : open.length + ' öppna poster totalt.') + '</small>', link('tasks','Visa checklistan','ArrowUpRight'));
  const index = {};
  for (const [k,t] of Object.entries({doc:'documents',stripe:'stripe_rows',stripeInvoice:'stripe_invoices',bank:'bank_rows',voucher:'vouchers'}))
    index[k] = new Map(data(t).map(x=>[x.id,x]));
  index.bill = new Map(data('bills').map(x=>[x.document_id,x]));
  index.ai = new Map(data('analyses').filter(x=>x.document_id).map(x=>[x.document_id,x.result]));
  const taskView = S.page === 'tasks';
  const openKeys = new Set(open.map(x => x.flow));
  const section = ([key,title,path,hint]) => {
    const all = items.filter(x=>x.flow===key);
    const pending = all.filter(x=>x.state!=='ok'), complete = all.filter(x=>x.state==='ok');
    const status = !all.length ? 'empty' : pending.length ? 'open' : 'done';
    const line = !all.length ? 'Inga poster' : pending.length ? pending.length + ' av ' + all.length + ' kvar' : all.length + ' av ' + all.length + (all.length === 1 ? ' klar' : ' klara');
    const expand = (taskView && !S.param && openKeys.size === 1 && pending.length) || S.param===key || (S.param==='documents' && pending.some(x=>x.kind==='doc' && ['unposted','no_analysis','settlement'].includes(x.state)));
    const counts = new Map();
    for(const x of pending) counts.set(x.state,(counts.get(x.state)||0)+1);
    const listing = (rows) => '<ul>' + rows.map(x=>checkLine(x,index)).join('') + '</ul>';
    return '<details data-flow="' + key + '" class="check-flow is-' + status + '"' + (expand?' open':'') + '>' +
      '<summary><span aria-hidden="true">' + (status==='done'?'✓':status==='empty'?'–':'') + '</span><b>' + title +
      '</b><small>' + line + '</small>' + icon('ChevronRight') + '</summary>' +
      '<div class="check-info"><p>' + hint + '</p>' + link(path, key==='bank'?'Till bank och import':'Öppna ' + (path==='in'?salesLabel():path==='out'?'Inköp & utlägg':path.startsWith('stripe')?'Stripe':path==='bank'?'Bank':'Bokföring')) +
      (pending.length ? '<p><b>' + [...counts].map(([k,n])=>n + ' · ' + checkLabels[k]).join(' &nbsp; ') + '</b></p>' + listing(pending) : '') +
      (complete.length ? '<details><summary>Visa klara (' + complete.length + ')</summary>' + listing(complete) + '</details>' : '') +
      '</div></details>';
  };
  if (taskView) {
    const flows = groups.flatMap(([, rows]) => rows);
    const active = flows.filter(([key]) => openKeys.has(key));
    const other = flows.filter(([key]) => !openKeys.has(key));
    const showOther = other.some(([key]) => key === S.param);
    const remaining = open.length === 1 ? '1 öppen post' : open.length + ' öppna poster';
    const emptyState = items.length
      ? 'Inga öppna poster bland periodens registrerade underlag och transaktioner.'
      : 'Det finns inga poster att kontrollera för vald period.';
    return panel('Periodens checklista', (active.length
      ? '<div class="open-tasks">' + active.map(section).join('') + '</div>'
      : empty(emptyState)) +
      (other.length ? '<details class="other-checks"' + (showOther ? ' open' : '') +
        '><summary>Övriga kontroller (' + other.length + ')</summary>' + other.map(section).join('') + '</details>' : '') +
      row(link('assistant/period','Till konteringen','ArrowUpRight','button quiet'), refresh),
      badge(remaining));
  }
  return panel('Periodens checklista',stats + '<div class="row">' +
    btn('toPeriod','Till konteringen','','quiet','ArrowDownLeft') +
    '<small>Öppna en rad för att se vad som återstår. Du startar konteringen själv.</small></div><div class="check-columns">' +
    groups.map(([heading,rows])=>'<section><h3>' + heading + '</h3>' + rows.map(section).join('') + '</section>').join('') +
    '</div><small>Bockarna uppdateras från registrerade poster. Samma affär kan ingå i flera kontroller. En tom kategori visar att det saknas poster för den valda perioden.</small>',refresh);
}
actions.refreshChecks = async () => {
  const w = S.w;
  await refresh();
  if (S.w === w) render();
};
actions.toPeriod = () => {
  const section = $('[data-do=runPeriod]')?.closest('section');
  if (section) section.scrollIntoView({block:'center'});
};
