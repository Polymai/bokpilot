// Read-only evidence. Recompute proposals from today's bank state, never from a saved allocation.
function historyMatches(r,bank) {
  const available=bank.filter(b=>b.day.slice(0,4)>r.year && b.currency==='SEK' && b.amount>0);
  const candidates=r.sales.map(s=>{
    const direct=s.type==='Benifex Direkt';
    const min=direct?s.period+'-01':plusDays(s.due,-7),max=plusDays(s.due,direct?40:s.type==='Epassi'?35:10);
    const fits=b=>b.amount===s.gross-s.fee && b.day>=min && b.day<=max;
    return [
      ...r.bank.credits.filter(b=>fits(b)&&b.kind===(direct?'direct':'bg')),
      ...available.filter(b=>fits(b)&&(direct?/benif/i:/^(bg\b|bankgiro)|epassi|benif/i).test(b.reference)),
    ];
  });
  return r.sales.map((s,i)=>{
    const group=candidates[i], b=group[0];
    const unique=group.length===1 && candidates.filter(list=>list.includes(b)).length===1;
    const valid=unique && !b.dismissed && !b.allocated;
    return {...s,bank:valid?b:null,
      state:!group.length?'Insättning saknas':!unique?'Flera möjligheter':b.allocated?'Redan helt eller delvis matchad':b.dismissed?'Avvisad':b.id?'Förslag':'I kontoutdraget'};
  });
}
function storedHistory() {
  if(!book())return [];
  return data('history_reviews').filter(h=>h.workspace_id===S.w && h.report?.version===1)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
function historySummary() {
  if(!book())return '';
  const review=storedHistory().find(h=>Number(h.report.year)+1===Number(S.year));
  return link('periods','Startläge '+S.year,'ArrowUpRight')+link('exchange/history',review?'Avstämning från '+review.report.year:'Stäm av tidigare år','ArrowUpRight');
}
function historyReport(r) {
  const {bank:b,stripe:s,closing:c}=r;
  const rows=historyMatches(r,data('bank_rows'));
  const cross=rows.filter(x=>x.bank?.day.slice(0,4)>r.year).sort((a,b)=>a.bank.day.localeCompare(b.bank.day));
  const gross=total(cross,x=>x.gross), fees=total(cross,x=>x.fee);
  const cash=b.balance!=null && s.balance!=null?b.balance+s.balance:null;
  const costs=Object.entries(r.costs), count=total(costs,x=>x[1]);
  const fmt=v=>v==null?'Saknas':money(v);
  const line=(title,n)=>'<div class="history-line"><span>'+esc(title)+'</span><strong>'+esc(n)+'</strong></div>';
  const list=items=>items.map(x=>'<div class="history-entry"><div><b>'+esc(x.type+' · '+x.period)+'</b><small>'+
    esc((x.bank?.day||x.state)+(x.fee?' · avgift '+money(x.fee):''))+'</small></div><div><b>'+money(x.gross-x.fee)+'</b><small>'+
    (x.bank?.id?btn('historyBank','Visa bankrad',x.bank.id,'quiet'):x.bank?'I kontoutdraget':'Kontrollera')+'</small></div></div>').join('');
  const other=rows.filter(x=>!cross.includes(x));
  const checked=c && cash!=null && Math.round(cash/100)===Math.round(c.cash/100) && !b.gaps && !s.gaps;
  return '<div class="history-review"><div class="check-stats">'+
    [[r.unique,'Unika filer'],[r.duplicates,'Överhoppade dubbletter'],[cross.length,'Förslag över årsskiftet'],[r.errors,'Ej identifierade filer']]
    .map(([n,label])=>'<div><strong>'+esc(n)+'</strong>'+label+'</div>').join('')+'</div>'+
    '<div class="history-grid"><div><h3>Föreslagna inbetalningar efter årsskiftet</h3>'+
    (cross.length?list(cross)+line('Insatt på banken',money(gross-fees))+line('Avgifter',money(fees))+line('Försäljning före avgifter',money(gross)):
      '<p>Inga entydiga öppna förslag. Kontrollera att nästa års bankrader har importerats.</p>')+
    (other.length?'<details><summary>Övriga avräkningar · '+other.length+'</summary>'+list(other)+'</details>':'')+
    '<small>Förslag bygger på belopp, datum och banktext. De uppdateras när bankrader matchas eller avvisas.</small></div>'+
    '<div><h3>Bokslut '+esc(r.year)+'</h3>'+line('SEB',fmt(b.balance))+line('Stripe',fmt(s.balance))+
    line('Summa',fmt(cash))+line('Kassa och bank i årsredovisningen',fmt(c?.cash))+
    (checked?badge('Stämmer i hela kronor'):'<small>Kontrollera saldon och perioder.</small>')+
    line('Kundfordringar i årsredovisningen',fmt(c?.receivables))+
    (c&&cross.length?'<div class="history-warn">'+line('Skillnad mot öppna förslag före avgifter',money(gross-c.receivables))+
    '<small>Jämförelsen visar inte vilka poster som bokfördes. Beloppet ändras när förslag stängs. Ingen justering görs.</small></div>'+yearEndReview(r):
    '<small>En årsredovisning och öppna förslag behövs för jämförelsen.</small>')+
    '</div></div>'+ (count?'<small>'+esc(count)+' kostnadsunderlag är sorterade per leverantör. Betalningssätt och kontering återstår att kontrollera.</small>':'')+
    '<details><summary>Kontroller och kostnader</summary>'+
    line('SEB · '+(b.start||'–')+' till '+(b.end||'–'),b.months+' utdrag · '+b.transactions+' transaktioner')+
    line('Saldo- och periodglapp mellan utdrag',b.gaps+s.gaps)+
    line('Benifex',r.orders+' order')+line('Epassi · specifikation, netto',fmt(r.epassiXls||null))+
    line('Stripe · fakturanummer med PDF eller kvitto',s.paired+' av '+s.paid)+line('Stripe · försäljning / avgifter',money(s.gross)+' / '+money(s.fees))+
    line('Kostnadsunderlag',count+' unika filer')+costs.map(([k,n])=>line(k,n)).join('')+
    '<small>Kostnader grupperas efter mapp. Betalning med eget kort eller företagskonto och kontering är inte kontrollerade. Sammanställningar räknas inte som extra försäljning.</small></details></div>';
}
function historyPanel() {
  if(!book())return '';
  const preview=S.historyPreview?.workspace===S.w?S.historyPreview:null, saved=storedHistory();
  let body='<p>Jämför tidigare års underlag med bankrader i Bokpilot. Originalen läses på datorn. Inget bokförs och inga ingående saldon ändras.</p>';
  if(preview){
    const done=saved.some(h=>h.fingerprint===preview.fingerprint);
    const ordered=preview.files.slice().sort((a,b)=>Number(b.status==='Dubblett')-Number(a.status==='Dubblett'));
    body+=historyReport(preview.report)+
      (preview.errors.length?'<details open><summary>Kontrollera dessa filer</summary>'+preview.errors.map(i=>'<p>'+esc(preview.files[i].name)+' · '+esc(preview.files[i].status)+'</p>').join('')+'</details>':'')+
      '<details><summary>Visa alla '+preview.files.length+' filer lokalt</summary>'+ordered.map(f=>'<p>'+esc(f.name)+' · '+esc(f.status)+'</p>').join('')+'</details>'+
      '<small>Rapporten sparar summeringar och betalningsuppgifter för '+esc(company().name)+'. Filnamn, original och personuppgifter från beställningarna följer inte med.</small>'+
      row(done?badge('Redan sparad'):btn('saveHistory','Spara rapport','','primary'),btn('closeHistory','Stäng förhandsgranskning','','quiet'));
  }else{
    for(const [i,h] of saved.entries()){
      try {body+='<details '+(i===0?'open':'')+'><summary>Avstämning '+esc(h.report.year)+' · sparad '+esc(h.created_at.slice(0,10))+'</summary>'+historyReport(h.report)+(h.report.openingDraft ? '<details><summary>Preliminär ingående balans</summary>'+openingEvidence(h.report)+'</details>' : '')+'</details>';}
      catch {body+=empty('Kunde inte visa den sparade rapporten.');}
    }
    const form=formBox('historyZip',
      '<p>Välj en ZIP med SEB-utdrag, Benifex-specifikationer, Epassi och Stripe. Lägg kostnadsfiler under Kostnader / år / månad / leverantör.</p>'+
      field('zip','Underlag i ZIP · högst 50 MB','','file','accept=".zip" required')+
      field('annual','Årsredovisning i PDF (valfritt)','','file','accept=".pdf"'),'Granska arkivet');
    body+=saved.length?'<details><summary>Granska ett nytt arkiv</summary>'+form+'</details>':form;
  }
  return panel('Stäm av tidigare år','<div class="history-view">'+body+'</div>');
}
forms.historyZip=async p=>{
  if(!book())return;
  const workspace=S.w,org=company().org,signal=S.busy?.signal,controller=S.controller;
  const {scanHistory}=await import('../api/history.mjs?v=2.10.0');
  const current=()=>workspace===S.w && controller===S.controller && book() && !signal?.aborted;
  const result=await scanHistory(p.zip,p.annual,org,(n,count)=>{
    if(!current())throw Error('Avbruten.');
    $('#busy strong').textContent='Granskar fil '+n+' av '+count+'…';
  });
  if(!current())return;
  S.historyPreview={workspace,...result};
  render();
};
actions.closeHistory=()=>{S.historyPreview=null;render();};
actions.saveHistory=async()=>{
  const x=S.historyPreview;
  if(!book() || !x || x.workspace!==S.w)return;
  const {error}=await db.from('history_reviews').insert({workspace_id:S.w,fingerprint:x.fingerprint,report:x.report});
  if(error && error.code!=='23505')throw error;
  if(S.w!==x.workspace)return;
  await refresh();
  if(S.w===x.workspace && storedHistory().some(h=>h.fingerprint===x.fingerprint)){
    S.historyPreview=null;render();notify('Avstämningen är sparad. Ingen bokföring har ändrats.');
  }
};
actions.historyBank=id=>{
  const b=findRow('bank_rows',id);
  if(!b || !book())return;
  const w=S.w;S.year=Number(b.day.slice(0,4));S.month='';
  return refresh().then(()=>{if(w===S.w && findRow('bank_rows',id))go('bank/'+id);});
};
