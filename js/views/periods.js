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

// Imported statements are read-only sources. Only real fiscal years can become S.year.
function previousStatements(){
  const years=data('years').filter(y=>y.workspace_id===S.w);
  const known=new Set(years.map(y=>y.year));
  const sources=[];
  for(const next of years){
    const year=next.year-1;
    if(known.has(year))continue;
    const end=year+'-12-31';
    const balances=data('openings').filter(o=>o.workspace_id===S.w && o.year===next.year);
    const start=next.sie_prior_start?.slice(0,10);
    const receipt=book() && data('analyses').find(a=>a.workspace_id===S.w && a.actor===S.session.user.id &&
      a.model==='bokpilot-rules-v1' && a.result?.intent==='sie-review' &&
      a.result.source==='UB' && a.result.year===next.year);
    if(balances.length && (start || receipt)){
      const range=start && start.slice(0,4)!==String(year)?start.slice(0,4)+'–'+year:String(year);
      const body=pastBook(year);
      sources.push({year,label:range+(body?' · Avslutat':' · Saldon'),start,end,next,balances,body,excluded:receipt?.result.excluded});
      continue;
    }
    const draft=book() && data('opening_drafts').find(d=>d.workspace_id===S.w && d.year===next.year);
    if(draft?.body?.rows?.length)sources.push({year,label:year+' · Årsredovisning',end,next,draft});
  }
  return sources.sort((a,b)=>b.year-a.year);
}
// A draft can be reviewed via settings. It is not a registered year.
function historyYears(){
  const previous=previousStatements().filter(s=>s.balances || data('openings').some(o=>
    o.workspace_id===S.w && o.year===s.next.year)).map(s=>({...s,range:s.label.split(' · ')[0]}));
  const closed=data('years').filter(y=>y.workspace_id===S.w && y.closed)
    .map(({year})=>({year,range:String(year),closed:true}));
  return [...closed,...previous].sort((a,b)=>b.year-a.year);
}
function priorVoucherNote(count,preview=false){
  if(Number.isInteger(count) && count>0)return (count===1?'En händelse':count+' händelser')+
    (preview?' stannar i filen.':' finns bara i SIE-filen.');
  return 'Bara saldon följer med.';
}
function openingSummary(){
  if(!book())return '';
  const count=data('openings').filter(o=>o.workspace_id===S.w && o.year===S.year).length;
  const draft=!count && storedOpening();
  if(!count && !draft)return '';
  const past=previousStatements().find(s=>s.next.year===S.year && s.balances);
  if(past?.body)return '<section class="opening-summary">'+icon('CircleCheck')+
    '<div><strong>Tidigare bokföring · '+esc(past.label.split(' · ')[0])+'</strong><p>'+
    past.body.events.length+' händelser sparade. '+count+' saldon följer med till '+S.year+'.</p></div>'+
    link('yearEnd/'+past.year,'Visa tidigare år','ArrowRight')+'</section>';
  const title=draft?'Årsredovisning '+(S.year-1)+' · Utkast':
    past?'Bokslut '+past.year+' → '+S.year:'Ingående balanser '+S.year;
  const text=draft?'Beloppen är sparade men används ännu inte i bokföringen.':
    count+(count===1?' saldo':' saldon')+' gäller från 1 januari '+S.year+'.'+(past?' '+priorVoucherNote(past.excluded):'');
  return '<section class="opening-summary'+(draft?' is-draft':'')+'">'+
    icon(draft?'FileText':'CircleCheck')+'<div><strong>'+title+'</strong><p>'+text+'</p></div>'+
    link(past?'yearEnd/'+past.year:'settings/years',draft?'Granska beloppen':'Visa saldon','ArrowRight')+'</section>';
}
views.yearEnd=()=>{
  const selected=historyYears().find(s=>String(s.year)===S.param);
  const past=selected?.closed?closedStatement(selected.year):
    selected || previousStatements().find(s=>String(s.year)===S.param && s.draft);
  const back=link('dashboard','Till översikten för '+S.year,'ArrowLeft');
  if(!past)return back+empty('Det finns inget sparat bokslutsunderlag för det här året.');
  const {start,end,next,balances,draft}=past;
  const rows=balances?balances.slice().sort((a,b)=>a.account.localeCompare(b.account)).map(o=>({
    label:past.body?pastName(past.body,o.account)+' · '+o.account:o.account+' · '+(next.sie_chart?.[o.account] || data('accounts').find(a=>a.code===o.account)?.name || 'Konto'),
    side:o.account[0],amount:o.amount
  })):draft.body.rows.map(r=>({
    label:r.key==='cash'?'Kassa och bank':statementAccounts[r.key]?.[1]||r.key,
    side:statementAccounts[r.key]?.[0][0],amount:r.amount
  }));
  const section=(side,title)=>{
    const entries=rows.filter(r=>r.side===side);
    const sign=side==='1'?1:-1;
    const line=(name,value)=>'<div class="balance-line"><span>'+esc(name).replaceAll('/','/<wbr>')+'</span><b>'+money(sign*value||0)+'</b></div>';
    return '<section><h3>'+title+'</h3>'+entries.map(r=>line(r.label,r.amount)).join('')+
      line('Summa',total(entries,r=>r.amount))+'</section>';
  };
  const sheet='<div class="past-balances">'+section('1','Tillgångar')+section('2','Eget kapital och skulder')+'</div>';
  if(past.body)return pastPage(past,back,sheet);
  const current=next.year===S.year;
  const registered=data('openings').some(o=>o.workspace_id===S.w && o.year===next.year);
  const scope=balances?'De här saldona från SIE-filen används som ingående balanser den 1 januari '+next.year+'. '+priorVoucherNote(past.excluded):
    'Belopp i årsredovisningen den '+end+'. '+(registered?'Registrerade startsaldon visas separat.':'Utkastet påverkar inte bokföringen.');
  const jump=current && book()?row(link('settings/years',registered?'Visa ingående balanser för '+next.year:'Granska beloppen','ArrowRight'),
    (balances && sieReports().some(a=>a.result.source==='UB'))?link('assistant/sie','Visa importrapport','FileText'):''):'';
  return back+panel(balances?'Saldon vid årets slut '+past.year:'Årsredovisning '+past.year,
    (balances && start?'<small>Räkenskapsår '+esc(start)+' – '+end+'</small>':'')+
    '<p>'+scope+'</p>'+jump+
    sheet+attachPastBooks(past),
    badge('Läsvy'));
};
