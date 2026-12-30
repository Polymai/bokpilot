async function checkSieFile(check){
  const {w,year,page,busy}=S;
  try{await check();}catch(e){
    if(w!==S.w || year!==S.year || page!==S.page || busy.signal.aborted)return;
    dialog('SIE-importen stoppades','<div class="stack"><strong>Inget har sparats.</strong><p>'+esc(explain(e))+'</p>'+row(btn('close','Tillbaka','','primary'))+'</div>');
  }
}
// File checks run on the device. Read-back checks are part of the posting transaction.
function sieControl(text,source){
  const control={excluded:0,compared:0,checkedLines:0};
  const moved=new Map(), expected=new Map(), refs=new Set(), initial=new Set();
  const fail=reason=>{throw Error(reason+' Kontrollera exporten hos din redovisningsbyrå.');};
  const amount=s=>{
    if(!/^[-+]?\d+(?:\.\d{1,2})?$/.test(s))fail('Ett belopp i SIE-filen kan inte läsas.');
    const n=Math.round(Number(s)*100);
    if(!Number.isSafeInteger(n))fail('Ett belopp är för stort.');
    return n;
  };
  const add=(code,n)=>{
    const balance=(moved.get(code)||0)+n;
    if(!Number.isSafeInteger(balance))fail('Saldot är för stort.');
    moved.set(code,balance);
  };
  let voucher=null, count=0;
  for(const raw of text.split(/\r\n?|\n/)){
    const line=raw.trim();
    if(line==='}' && voucher){
      if(voucher.balance!==0 || !voucher.lines)fail('Verifikation '+count+' balanserar inte.');
      voucher=null;
      continue;
    }
    // Only #TRANS contributes to balances. #RTRANS duplicates a #TRANS and #BTRANS is removed.
    if(!/^#(?:IB|UB|RES|VER|TRANS)(?:\s|$)/.test(line))continue;
    const [tag,a,b,c]=(line.match(/"[^"]*"|\{[^}]*\}|\S+/g)||[]).map(v=>v.replace(/^"|"$/g,''));
    if(tag==='#VER'){
      if(voucher)fail('En verifikation är ofullständig.');
      if(b && a && refs.has(a+':'+b))fail('Samma verifikationsnummer förekommer flera gånger.');
      if(a && b)refs.add(a+':'+b);
      count++;
      voucher={balance:0,lines:0};
    }else if(tag==='#TRANS'){
      if(!voucher || !/^\d{4}$/.test(a))fail('En bokföringsrad saknar konto eller verifikation.');
      const n=amount(c);
      voucher.balance+=n;
      voucher.lines++;
      control.checkedLines++;
      add(a,n);
    }else if(a==='0'){
      if(!/^\d{4}$/.test(b))fail('Ett saldo saknar konto.');
      if(tag==='#IB'){
        if(initial.has(b))fail('Ett ingående saldo finns flera gånger.');
        initial.add(b);
        add(b,amount(c));
      }else{
        if(expected.has(b))fail('Ett slutsaldo finns flera gånger.');
        expected.set(b,amount(c));
      }
    }
  }
  if(voucher)fail('Sista verifikationen är ofullständig.');
  if(count){
    for(const [code,value] of expected){
      if((moved.get(code)||0)!==value)fail('Saldot på konto '+code+' stämmer inte med filens bokföring.');
      control.compared++;
    }
    if(source==='UB')for(const [code,value] of moved)
      if(/^[12]/.test(code) && value && !expected.has(code))fail('Slutsaldo saknas för konto '+code+'.');
  }
  if(source!=='FULL')control.excluded=count;
  return control;
}
function sieReports(){
  return !book()?[]:data('analyses').filter(a=>a.workspace_id===S.w && a.actor===S.session.user.id &&
    a.model==='bokpilot-rules-v1' && a.result.intent==='sie-review' && a.result.year===S.year)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
const sieAdvice={
  sie_journal:'Kontrollera att du har kvar originalunderlagen till de importerade verifikationerna.',
  cash_check:'Jämför saldona med bankens och betaltjänsternas utdrag vid årsskiftet.',
  receivables:'Matcha inbetalningar för äldre kundfakturor mot kundfordringarna så att försäljningen inte räknas två gånger.',
  payables:'Matcha äldre leverantörsfakturor mot skulderna när de betalas.',
  accruals:'Kontrollera vilka betalningar som redan ingår i förra årets bokslut.',
  owner_debt:'Stäm av övriga skulder, till exempel privata utlägg, innan du registrerar återbetalningar.',
  vat_check:'Jämför momssaldot med den senaste momsredovisningen.'
};
const pendingSieReviews=new Set();
function sieReportCard(a){
  const r=a.result, full=r.source==='FULL', prior=r.source==='UB';
  const history=prior && pastBook(r.year-1);
  const lines=[
    r.balances?r.balances+' startsaldon kontrollerade mot sparade belopp.':'Inga startsaldon importerades.',
    r.chart?r.chart+(r.chart===1?' konto':' konton')+' från filen finns i kontoplanen.':'',
    full?r.vouchers+(r.vouchers===1?' verifikation':' verifikationer')+' och '+r.entries+' bokföringsrader sparades.':
      history?history.events.length+' händelser finns att läsa i det avslutade året.':r.excluded?priorVoucherNote(r.excluded):'Bara saldon fördes över.',
    r.stripe?'Stripe använder konto '+r.stripe+'.':''
  ].filter(Boolean);
  const picked=r.agent?.priorities?.map(x=>x.group).filter(g=>r.checks.includes(g))||[];
  const order=[...new Set([...picked,...r.checks])].filter(g=>Object.hasOwn(sieAdvice,g));
  const pending=pendingSieReviews.has(a.id);
  const follow=order.length?'<div class="sie-next"><strong>'+(picked.length?'AI-ekonomens nästa steg':'Bra att följa upp')+'</strong>'+
    '<p>'+esc(sieAdvice[order[0]])+'</p>'+
    (order.length>1?'<details><summary>Visa fler kontroller ('+(order.length-1)+')</summary><ul>'+order.slice(1).map(g=>'<li>'+esc(sieAdvice[g])+'</li>').join('')+'</ul></details>':'')+
    (!r.agent?(pending?'<small role="status">AI-ekonomen prioriterar kontrollerna…</small>':
      '<small>AI-prioriteringen saknas. Importen är sparad.</small>'+btn('reviewSie','Försök igen',a.id,'quiet','Sparkles')):'')+'</div>':'';
  return '<div class="sie-receipt" data-sie-receipt="'+esc(a.id)+'">'+
    '<div class="row">'+badge('Importen är klar')+'<strong>'+(full?'Bokföring för '+r.year:prior?'Bokslut '+(r.year-1)+' → '+r.year:'Startsaldon för '+r.year)+'</strong></div>'+
    (prior && S.year===r.year && previousStatements().some(s=>s.balances && s.next.year===r.year)?
      link('yearEnd/'+(r.year-1),history?'Visa tidigare bokföring':'Visa saldon från '+(r.year-1),'ArrowRight'):'')+
    '<ul>'+lines.map(s=>'<li>'+icon('Check')+esc(s)+'</li>').join('')+'</ul>'+
    '<details><summary>Så kontrollerades importen</summary>'+
    (r.balances?'<p>Debet '+money(r.debit)+' · Kredit '+money(r.credit)+' · Skillnad '+money(r.debit-r.credit)+'</p>':'')+
    '<p>'+(r.compared?r.checkedLines+' bokföringsrader i filen räknades igenom. '+r.compared+(r.compared===1?' slutsaldo stämde.':' slutsaldon stämde.'):
    'Filen gav ingen fullständig jämförelse mellan bokföringsrader och slutsaldon.')+'</p>'+
    '<small>Kontrollen gäller överföringen. Banken och originalunderlagen har inte stämts av.</small></details>'+follow+'</div>';
}
function sieReportPanel(history=false){
  const [last,...older]=sieReports();
  if(!last)return '';
  const rowTitle=a=>new Date(a.created_at).toLocaleString('sv-SE',{dateStyle:'short',timeStyle:'short'});
  const report=a=>'<small>'+esc(rowTitle(a))+'</small>'+sieReportCard(a);
  return panel('SIE-rapport',report(last)+(history?older.map(a=>'<details><summary>Import '+esc(rowTitle(a))+'</summary>'+sieReportCard(a)+'</details>').join(''):''),
    history?link('dashboard','Till översikten','ArrowRight'):link('assistant/sie','Alla SIE-rapporter','ArrowRight'));
}
function updateSieReport(a){
  for(const el of $$('[data-sie-receipt]'))if(el.dataset.sieReceipt===a.id){
    const target=el.querySelector('.sie-next');
    if(!target)continue;
    const expanded=target.querySelector('details')?.open;
    const temp=document.createElement('template');
    temp.innerHTML=sieReportCard(a);
    const next=temp.content.querySelector('.sie-next');
    if(expanded && next.querySelector('details'))next.querySelector('details').open=true;
    target.replaceWith(next);
  }
}
async function reviewSieReceipt(a){
  if(!a || !a.result.checks.length || a.result.agent || pendingSieReviews.has(a.id))return;
  const w=S.w;
  pendingSieReviews.add(a.id);
  updateSieReport(a);
  try{
    const agent=await edge('period-agent',{id:a.id});
    if(w===S.w && a.actor===S.session?.user.id){
      a.result.agent=agent;
      const fresh=findRow('analyses',a.id);
      if(fresh)fresh.result.agent=agent;
    }
  }catch{ /* The saved receipt remains available when AI is offline. */ }
  finally{
    pendingSieReviews.delete(a.id);
    if(w===S.w && book() && a.actor===S.session?.user.id)updateSieReport(a);
  }
}
actions.reviewSie=id=>reviewSieReceipt(sieReports().find(a=>a.id===id));
async function finishSieReview(result,w,year,routeTo,stripe){
  if(w!==S.w)return;
  S.sie=null;
  S.openingView=null;
  $('#modal').close();
  try{await refresh();}catch{
    if(w===S.w)notify('Importen är sparad. Ladda om sidan för att se rapporten hos AI-ekonomen.',true);
    return;
  }
  if(S.w!==w || S.year!==year)return;
  const a=sieReports().find(x=>x.id===result.id);
  if(!a){
    render();
    notify('Importen är sparad. Rapporten kunde inte hämtas. Ladda om sidan.',true);return;
  }
  if(stripe)company().stripe_account=stripe;
  go(routeTo);
  window.scrollTo(0,0);
  void reviewSieReceipt(a);
}
