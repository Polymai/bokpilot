// A year-end comparison is never an opening entry or a source for posting.
function yearEndReview(report) {
  const x=report?.yearEndReview;
  if (!book() || x?.version!==1 || x.state!=='unresolved' || x.currency!=='SEK' ||
      !Array.isArray(x.orders) || !x.orders.length || !x.orders.every(o=>o && Number.isSafeInteger(o.amount)))return '';
  const b=findRow('bank_rows',x.bankId);
  const held=b && b.workspace_id===S.w && bankHold(b.id) && Math.abs(b.amount)>b.allocated;
  return '<div class="history-warn" data-review-orders><strong>'+esc(x.provider)+' · '+money(total(x.orders,o=>o.amount))+
    ' · årstillhörighet oklar</strong><small>Beloppet kan avse '+esc(x.possibleYear)+
    '. Det är inte fastställt om köpen ingår i tidigare bokslut. Ingen ny intäkt eller moms har registrerats av denna kontroll.</small>'+
    (held?'<small>Automatisk matchning är pausad för hela insättningen på '+money(b.amount)+' den '+esc(b.day)+'.</small>'+
      btn('historyBank','Visa bankrad',b.id,'quiet'):'')+
    '<details><summary>Visa orderreferenser</summary>'+x.orders.map(o=>'<small>'+esc(o.day)+' · '+esc(o.reference)+' · '+money(o.amount)+'</small>').join('')+'</details></div>';
}
function openingEvidence(report) {
  const d=report?.openingDraft, a=d?.amounts;
  if (!book() || d?.version!==1 || d.status!=='preliminary' || d.unit!=='SEK' ||
      !/^\d{4}$/.test(report.year) || d.asOf!==String(Number(report.year)+1)+'-01-01' ||
      d.sourceDate!==report.year+'-12-31' || !a) return '';
  const assets=[['Kundfordringar',a.receivables],['Kassa och bank',a.cash]];
  const equity=[['Aktiekapital',a.shareCapital],['Årets resultat',a.result],['Skatteskulder',a.taxLiabilities],
    ['Övriga skulder',a.otherLiabilities],['Upplupna kostnader och förutbetalda intäkter',a.accruals]];
  const valid=[...assets,...equity].every(([,v])=>Number.isSafeInteger(v) && Math.abs(v)<=1e14) &&
    report.closing?.cash===a.cash && report.closing?.receivables===a.receivables &&
    [assets,equity].every(group=>total(group,([,v])=>v)===d.sourceTotal);
  if (!valid) return empty('Kontrollera underlaget mot balansräkningen. Beloppen kan inte verifieras.');
  const group=(title,lines)=>'<div><h3>'+title+'</h3>'+[...lines,['Summa',d.sourceTotal]].map(([label,v])=>
    '<div class="history-line"><span>'+label+'</span><strong>'+money(v)+'</strong></div>').join('')+'</div>';
  const cash=report.bank?.balance, stripe=report.stripe?.balance;
  const detail=[cash,stripe].every(Number.isSafeInteger) && Math.round((cash+stripe)/100)*100===a.cash ?
    '<small>SEB '+money(cash)+' och Stripe '+money(stripe)+' ger '+money(cash+stripe)+'. Årsredovisningen visar hela kronor.</small>':'';
  return '<div class="history-review" data-opening-evidence><div class="row">'+badge('Preliminärt · ej bokfört')+
    '<span>Balansräkning '+esc(d.sourceDate)+' · underlag för '+esc(d.asOf)+'</span></div>'+
    '<div class="history-grid">'+group('Tillgångar',assets)+group('Eget kapital och skulder',equity)+'</div>'+detail+yearEndReview(report)+
    '<div class="history-warn"><strong>Återstår att utreda</strong><small>Vilka fakturor ingår i kundfordringarna? Vad ingår i övriga skulder? Ingen del har antagits vara privata utlägg.</small></div>'+
    '<small>Beloppen är sammanställda per post i årsredovisningen. De påverkar inte kontosaldon, rapporter eller kontering.</small></div>';
}
function periodOpeningEvidence() {
  if (!book()) return '';
  const h=storedHistory().find(x=>x.report.openingDraft?.asOf===S.year+'-01-01');
  if (!h) return '';
  const content=openingEvidence(h.report);
  return content ? panel('Underlag för ingående balans '+S.year,content,link('exchange/history','Visa avstämningen','ArrowUpRight')) : '';
}
views.periods = () =>
  periodOpeningEvidence() +
  panel(
    'Räkenskapsår',
    row(
      ...data('years').map((y) => badge(y.year + (y.closed ? ' · Stängt' : ' · Öppet'))),
      book() ? btn('year', 'Lägg till år') : '',
      book() ? btn('journal', 'Ingående balans', 'opening') : '',
    ) +
      table(
        ['Period', 'Status', 'Öppna kontroller', ''],
        months.map((t, i) => {
          let m = S.year + '-' + String(i + 1).padStart(2, '0'),
            locked =
              data('periods').some((x) => x.month === m && x.locked) ||
              data('years').find((y) => y.year === S.year)?.closed;
          return [
            t,
            badge(locked ? 'Låst' : 'Öppen'),
            controls(m + '-01', m + '-31').length,
            book() && !locked ? (i === 11 ? link('closing', 'Bokslut') : btn('lock', 'Lås', m)) : '',
          ];
        }),
      ),
  ) +
  panel(
    'Ingående balans',
    table(
      ['Konto', 'Saldo'],
      data('openings')
        .filter((o) => o.year === S.year)
        .map((o) => [link('reports/ledger/' + o.account, o.account), numberCell(o.amount)]),
      'Inga registrerade ingående saldon.',
    ),
  ) +
  panel(
    'Avskrivningar och periodiseringar',
    table(
      ['Plan', 'Konton', 'Bokfört', 'Nästa belopp', ''],
      data('plans_finance').map((x) => [
        esc(x.name),
        esc(x.debit + ' / ' + x.credit),
        x.completed + ' / ' + x.months,
        x.completed < x.months
          ? numberCell(
              Math.round((x.total * (x.completed + 1)) / x.months) -
                Math.round((x.total * x.completed) / x.months),
            )
          : 'Klar',
        book() && x.completed < x.months ? btn('installment', 'Bokför nästa', x.id) : '',
      ]),
    ),
    book() ? btn('plan', 'Ny plan') : '',
  ) +
  panel(
    'Valutakurser',
    table(
      ['Datum', 'Valuta', 'Kurs i SEK', 'Källa'],
      data('rates').map((x) => [x.day, x.currency, esc(x.rate), esc(x.source)]),
    ),
    book() ? btn('rate', 'Ny kurs') : '',
  );
actions.lock = (m) =>
  confirmAction('Lås period', m + ' · Perioden kan inte öppnas igen.', () =>
    commit('lock', { month: m }, 'lock:' + m),
  );
actions.year = () => dialog('Nytt år', formBox('year', field('year', 'År', +S.year + 1, 'number'), 'Spara'));
actions.rate = () =>
  dialog(
    'Ny valutakurs',
    formBox(
      'rate',
      field('day', 'Datum', today(), 'date') +
        field('currency', 'Valuta', 'EUR') +
        field('rate', 'SEK per enhet', '', 'number', 'required min=".000001" step=".000001"') +
        field('source', 'Källa'),
      'Spara',
    ),
  );
actions.plan = () =>
  dialog(
    'Ny plan',
    formBox(
      'plan',
      select('kind', 'Typ', ['Avskrivning', 'Periodisering']) +
        field('name', 'Beskrivning') +
        amount('total', 'Totalt belopp') +
        field('months', 'Antal månader', 12, 'number') +
        field('day', 'Första månad', today(), 'date') +
        grid(
          select('debit', 'Debet', accountOptions(), '7832'),
          select('credit', 'Kredit', accountOptions(), '1229'),
        ),
      'Spara plan',
    ),
  );
forms.plan = (p, f) => commit('plan', { ...p, total: ore(p.total) }, requestId(f));
actions.installment = (id) => {
  let x = findRow('plans_finance', id);
  confirmAction('Bokför nästa period', x.name + ' · ' + x.debit + ' / ' + x.credit, () =>
    commit('installment', { id, completed: x.completed }, id + ':' + x.completed),
  );
};
