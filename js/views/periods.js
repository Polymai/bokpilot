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
  const line=(name,v)=>'<div class="history-line"><span>'+esc(name)+'</span><strong>'+money(v)+'</strong></div>';
  const detail=(name,v,tag,body)=>'<details class="start-item"><summary><span>'+esc(name)+
    '<small>'+esc(tag)+'</small></span><b>'+money(v)+'</b></summary><div>'+body+'</div></details>';
  const cash=report.bank?.balance, stripe=report.stripe?.balance;
  const balances=[cash,stripe].every(Number.isSafeInteger);
  const agrees=balances && !report.bank.gaps && !report.stripe.gaps && Math.round((cash+stripe)/100)*100===a.cash;
  const cashInfo=balances ? line('SEB',cash)+line('Stripe',stripe)+line('Tillsammans',cash+stripe)+
    '<small>'+(agrees?'Summan stämmer med årsredovisningen avrundad till hela kronor.':'Summorna skiljer sig eller det finns luckor i utdragen.')+'</small>' :
    '<small>Saldo enligt årsredovisningen. Det saknas jämförbara saldon från SEB eller Stripe vid årsskiftet.</small>';
  const candidates=Array.isArray(report.sales) && Array.isArray(report.bank?.credits) ?
    historyMatches(report,data('bank_rows').filter(b=>b.workspace_id===S.w)).filter(x=>x.bank?.day>d.sourceDate && x.period?.startsWith(report.year+'-')) : [];
  const gross=total(candidates,x=>x.gross), fees=total(candidates,x=>x.fee);
  const gap=gross-a.receivables;
  const receivableInfo='<small>Det som kunderna enligt bokslutet var skyldiga företaget vid årsskiftet.</small>'+
    (candidates.length ? candidates.map(x=>line(x.type+' · '+x.period+' → '+x.bank.day,x.gross-x.fee)).join('')+
      line('Möjliga inbetalningar',gross-fees)+(fees?line('Avgifter',fees):'')+line('Före avgifter',gross)+
      line('Skillnad mot bokslutet',gap)+'<small>Jämförelsen gäller öppna bankförslag. De ändras när du matchar betalningar. Bokslutet visar inte vilka fakturor som ingår.</small>' :
      '<small>Det finns inga öppna bankförslag att jämföra med. Årsredovisningen visar bara totalsumman.</small>');
  const parts=d.resultParts;
  const calculation=Array.isArray(parts) && parts.length===4 && parts.every(Number.isSafeInteger) && total(parts,x=>x)===a.result;
  const resultInfo=calculation ? ['Nettoomsättning','Rörelsekostnader','Finansiella poster','Skatt på resultatet'].map((l,i)=>line(l,parts[i])).join('')+
    line('Årets resultat',a.result) : '<small>Vinst eller förlust efter skatt. Beräkningen visas när underlaget innehåller en specificerad resultaträkning.</small>';
  const source='Enligt balansräkningen';
  return '<div class="history-review" data-opening-evidence><div class="row">'+badge('Underlag från årsredovisningen')+
    '<span>Från bokslutet '+esc(d.sourceDate)+' till '+esc(d.asOf)+'</span></div>'+
    '<div class="history-grid"><div><h3>Tillgångar</h3>'+
    detail('Kassa och bank',a.cash,agrees?'Stämmer med utdragen':balances?'Kontrollera utdragen':source,cashInfo)+
    detail('Kundfordringar',a.receivables,candidates.length?(gap?'Skillnad '+money(Math.abs(gap)):'Samma totalsumma'):'Specifikation saknas',receivableInfo)+
    line('Summa tillgångar',d.sourceTotal)+'</div><div><h3>Eget kapital och skulder</h3>'+
    detail('Aktiekapital',a.shareCapital,source,'Ägarnas insatta aktiekapital enligt bokslutet.')+
    detail('Årets resultat',a.result,calculation?'Beräkningen stämmer':source,resultInfo).replace('<details ', '<details data-result-info ')+
    detail('Skatteskulder',a.taxLiabilities,source,'Skatt som företaget var skyldigt vid årsskiftet. Saldot visar inte när skatten betalades.')+
    detail('Övriga skulder',a.otherLiabilities,'Specifikation saknas','Bokslutet visar inte vem företaget är skyldigt pengar. Ingen del har räknats som privata utlägg.')+
    detail('Upplupna kostnader och förutbetalda intäkter',a.accruals,'Specifikation saknas','Kostnader som hör till det förra året eller pengar som betalats i förskott. Fördelningen framgår inte av totalsumman.')+
    line('Summa eget kapital och skulder',d.sourceTotal)+'</div></div>'+yearEndReview(report)+
    '<small>Båda sidor summerar till '+money(d.sourceTotal)+'. Det är en kontroll av summorna. Inga kontosaldon, rapporter eller bokningar ändras.</small></div>';
}
function startReport(){
  return storedHistory().find(h=>h.report.openingDraft?.asOf===S.year+'-01-01')?.report;
}
views.periods = () =>
  panel(
    'Räkenskapsår',
    row(
      ...data('years').map((y) => badge(y.year + (y.closed ? ' · Stängt' : ' · Öppet'))),
      book() ? btn('year', 'Lägg till år') : '',
      link('settings/years', 'Ingående balanser', 'ArrowUpRight'),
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
