function stats(list) {
  return (
    '<div class="metrics">' +
    list
      .map(
        ([name, value, route]) =>
          `<a href="#${route}"><small>${esc(name)}</small><strong>${money(value===0?0:value)}</strong>${icon('ArrowUpRight')}</a>`,
      )
      .join('') +
    '</div>'
  );
}
function extraTasks(checks) {
  const end = period()[1], now = today();
  const tasks = [
    ...openInvoices()
      .filter(x => x.due < now && x.day <= end)
      .map(x => ['invoices/' + x.id, 'Förfallen faktura ' + x.number, x.customer.name, x.due]),
    ...(checks ? [] : controls()),
    ...data('schedules')
      .filter(x => x.active && x.next_day <= now && x.next_day <= end)
      .map(x => ['invoices/' + x.invoice_id, 'Skapa återkommande faktura', 'Nytt utkast', x.next_day]),
  ];
  if (admin() && salesProfile()?.stripe && !data('connections').length)
    tasks.push(['stripe','Anslut Stripe','Direktimport av betalningar']);
  if (admin() && usesPayment('invoice') && !data('vouchers').length && !company().pay_to)
    tasks.push(['settings', 'Fyll i betalningsuppgifter', 'Mitt företag']);
  const reminder=openingReminder();
  if(reminder)tasks.unshift(['settings/years','Slutför importen av startsaldon för '+S.year,reminder]);
  return tasks;
}
function taskCount() {
  const checks = currentPeriodChecks();
  return (checks?.filter(x => x.state !== 'ok').length || 0) + extraTasks(checks).length;
}
views.tasks = () => {
  const checks = currentPeriodChecks();
  const tasks = extraTasks(checks);
  const links = tasks.map(([path, title, sub, date]) =>
    '<a class="task" href="#' + esc(path) + '">' + icon('ListChecks') + '<span>' + esc(title) +
    '<small>' + esc([sub, date].filter(Boolean).join(' · ')) + '</small></span>' + icon('ChevronRight') + '</a>');
  return periodChecklist() + (tasks.length || !checks
    ? panel(checks ? 'Övriga uppgifter' : 'Uppgifter',
      links.join('') || empty('Inga övriga uppgifter att visa.'), badge(tasks.length))
    : '');
};
function bankFlow() {
  const rows = data('bank_rows').filter(within);
  const incoming = total(rows, x => Math.max(0, x.amount));
  const outgoing = total(rows, x => Math.max(0, -x.amount));
  const bar = (label, amount) => '<div class="flow-amount"><div class="row spread"><span>' + label +
    '</span><strong>' + money(amount) + '</strong></div><div aria-hidden="true"><i style="width:' +
    (amount / Math.max(incoming, outgoing, 1) * 100) + '%"></i></div></div>';
  return panel('På bankkontot', rows.length
    ? bar('Pengar in', incoming) + bar('Pengar ut', outgoing) +
      '<small>Visar ' + rows.length + (rows.length === 1 ? ' importerad bankrad' : ' importerade bankrader') +
      ' för vald period.</small>'
    : empty('Det finns inga importerade bankrader för vald period.'),
    link('bank', rows.length ? 'Visa transaktioner' : 'Till banken', 'ArrowUpRight'));
}
function canStartBooks(){
  return book() && !openingLock() && !storedOpening();
}
function startBooks(){
  const returning=profileYear()?.started_empty;
  const heading='Ta med saldon från '+(S.year-1);
  const option=(id,ic,title,detail)=>'<button type="button" class="start-option" data-do="startBooks" data-id="'+id+'">'+
    '<span>'+icon(ic)+'</span><span><strong>'+title+'</strong><small>'+detail+'</small></span>'+icon('ChevronRight')+'</button>';
  return '<section class="start-books"><div class="start-body">'+
    '<span class="start-year">Räkenskapsår '+S.year+'</span>'+
    (returning?'<h2>'+heading+'</h2>':
      '<h2>Kom igång med Bokpilot</h2>'+
      btn('startBooks','Börja utan import','new','primary','ArrowRight')+
      '<small class="start-hint">Du kan lägga till tidigare saldon fram till årets första bokföring.</small>'+
      '<h3>'+heading+' '+badge('Valfritt')+'</h3>')+
    option('sie','Upload','Importera SIE-fil','Ta med förra årets saldon eller importera bokföringen för '+S.year+'.')+
    option('pdf','FileText','Importera årsredovisning','AI läser av balansräkningen i din PDF.')+
    '<div class="row start-links">'+btn('chooseOpening','Ange saldon manuellt','manual','quiet','Pencil')+
    (returning?link('dashboard','Till översikten','ArrowLeft'):'')+'</div>'+
    '</div><div class="start-coast" aria-hidden="true"></div></section>';
}
actions.startBooks=async(id,el)=>{
  if(!canStartBooks())throw Error('Företagets bokföring har ändrats. Ladda om sidan.');
  if(id==='sie')return go('exchange/start');
  if(id==='pdf'){
    history.pushState(null,'','#settings/years');
    S.openingView={mode:'pdf',w:S.w,year:S.year};
    render();window.scrollTo(0,0);return;
  }
  if(id!=='new')return;
  if(profileYear()?.started_empty)return go('dashboard');
  // Record only the choice to hide onboarding. No zero balances or journal entries.
  const {w,year}=S;
  await commit('start-empty',{year},requestId(el),()=>{
    if(S.w===w && S.year===year && S.page==='dashboard')go('dashboard');
  });
};
// Count the same open checks as Att göra. Recurring shortcuts never add to the count.
function homeTasks(){
  const checks=currentPeriodChecks(), extras=extraTasks(checks);
  const pending=[], completed=[];
  const rowLink=(path,title,n,done=false,all=n)=>{
    const label=done?(n===1?'1 klar':n+' klara'):(all>n?n+' av '+all:n)+' kvar';
    return '<a class="todo-item'+(done?' is-done':'')+'" href="#'+esc(path)+'"><span class="todo-box" aria-hidden="true">'+
      (done?icon('Check'):'')+'</span><span>'+esc(title)+'</span><small>'+label+'</small>'+icon('ChevronRight')+'</a>';
  };
  const labels={bank:'Matcha banktransaktioner',ledger:'Matcha bokförda betalningar',attachments:'Kontrollera bilagor',
    private:'Följ upp privata utlägg',expenses:'Gå igenom inköp',stripe:'Kontrollera Stripe',payouts:'Stäm av utbetalningar',
    stripeInvoices:'Stäm av Stripe-fakturor',benifex:'Kontrollera Benifex',epassi:'Kontrollera Epassi',sales:'Granska försäljning'};
  const byFlow=new Map();
  for(const item of checks||[]){
    const group=byFlow.get(item.flow)||{total:0,left:0};
    group.total++;
    if(item.state!=='ok')group.left++;
    byFlow.set(item.flow,group);
  }
  for(const [key,title] of Object.entries(labels)){
    const group=byFlow.get(key);
    if(!group)continue;
    if(group.left)pending.push(rowLink('tasks/'+key,title,group.left,false,group.total));
    else completed.push(rowLink('tasks/'+key,title,group.total,true));
  }
  const grouped=new Map();
  for(const [path,title] of extras){
    const isInvoice=path.startsWith('invoices/');
    const label=isInvoice?(title.startsWith('Förfallen')?'Följ upp förfallna fakturor':'Skapa återkommande fakturor'):title;
    const item=grouped.get(label)||{path,count:0};
    if(++item.count>1)item.path='tasks';
    grouped.set(label,item);
  }
  for(const [label,{path,count}] of grouped)pending.push(rowLink(path,label,count));
  const failed=book() && !checks;
  const emptyBank=book() && !data('bank_rows').some(within) && !profileYear()?.closed;
  const count=extras.length+(checks||[]).filter(x=>x.state!=='ok').length;
  const status=failed?'<div role="status">Alla kontroller kunde inte hämtas. '+btn('refreshChecks','Försök igen','','quiet')+'</div>':
    pending.length || (emptyBank && !completed.length)?'':'<p>'+(completed.length?'Inga öppna uppgifter för registrerade poster.':'Inga uppgifter att följa upp just nu.')+'</p>';
  const list=pending.slice(0,4).join('')+(pending.length>4?
    '<details><summary>Visa fler ('+(pending.length-4)+')</summary>'+pending.slice(4).join('')+'</details>':'');
  const done=completed.length?'<details><summary>Visa klara kontroller</summary>'+completed.join('')+'</details>':'';
  const bankHint=emptyBank?'<p>'+link('bank','Importera kontoutdrag')+' för att kunna matcha betalningar.</p>':'';
  const now='<section><div class="row spread"><h2>Att göra nu '+(!failed && count?badge(count):'')+'</h2>'+
    link('tasks','Visa alla','ArrowRight')+'</div>'+status+list+done+bankHint+(checks?.length?'<p>Bokpilot bockar av kontrollerna automatiskt.</p>':'')+'</section>';
  return '<div class="home-tasks">'+now+homeRoutines()+'</div>';
}
function homeRoutines(){
  const routine=(path,ic,label,when)=>'<a class="todo-item" href="#'+path+'">'+icon(ic)+'<span>'+label+
    '</span><small>'+esc(when)+'</small>'+icon('ChevronRight')+'</a>';
  const entries=[];
  if(write() && !profileYear()?.closed){
    entries.push(routine('out','Upload','Kvitton och utlägg','Vid köp'));
    if(usesPayment('invoice'))entries.push(routine('invoices','FileText','Kundfakturor','Vid försäljning'));
    if(['benifex','epassi'].some(showPartner) || manualPayments().length)
      entries.push(routine('in','ArrowDownLeft',salesLabel(),'Vid utbetalning'));
    if(usesPayment('invoice') && !data('contacts').some(x=>x.kind==='customer'))entries.push(routine('registers/customer','Users','Lägg till kund','Vid behov'));
    if(salesProfile()?.stripe || data('connections').length || data('stripe_rows').some(within))
      entries.push(routine('stripe','ReceiptText','Stripe','Vid utbetalning'));
    if(book()){
      entries.splice(1,0,routine('bank','Landmark','Stäm av banken','Vid nytt utdrag'),
        routine('assistant/period','Sparkles','Kontera med AI-ekonomen','Startas av dig'));
    }
  }
  if(book() && profileYear()?.vat_registration!=='no')entries.push(routine('reports/vat','ReceiptText','Kontrollera moms','Inför deklaration'));
  if(book())entries.push(routine('closing','ClipboardCheck','Bokslut','Vid årets slut'));
  return entries.length?'<section><h2>Löpande</h2>'+entries.slice(0,4).join('')+
    (entries.length>4?'<details><summary>Fler rutiner ('+(entries.length-4)+')</summary>'+entries.slice(4).join('')+'</details>':'')+'</section>':'';
}
views.dashboard = () => {
  const {income,cost,profit,cash,vat}=resultTotals(), unpaid=outstandingAt(period()[1]);
  const recent=data('vouchers').filter(within).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,5);
  const due=total(unpaid,x=>x.total-x.paid);
  const start=canStartBooks();
  const offerImport=start && profileYear()?.started_empty;
  if(offerImport && S.param==='setup')return startBooks();
  return (start && !offerImport?startBooks():'')+
    (offerImport?'<div class="row spread start-later">'+link('dashboard/setup','Ta med saldon från '+(S.year-1),'Upload')+
      '<small>Valfritt fram till årets första bokföring.</small></div>':'')+
    (admin() && !salesProfile()?paymentSettings():'')+homeTasks()+
    stats([['Omsättning',income,'reports/result'],['Kostnader',cost,'reports/result'],['Resultat',profit,'reports/result']])+
    '<div class="home-overview">'+panel('Intäkter och kostnader',chart(),badge(S.year))+
    panel('Att hålla koll på',[['Kassa och bank',cash,'reports/balance'],['Obetalt av kunder',due,'invoices'],['Moms att redovisa',vat,'reports/vat']].filter(([,amount,path])=>path!=='invoices'||showInvoices()||amount).map(([label,amount,path])=>
      '<a class="home-amount" href="#'+path+'"><span>'+label+'</span><strong>'+money(amount===0?0:amount)+'</strong>'+icon('ChevronRight')+'</a>').join(''))+'</div>'+
    (data('bank_rows').some(within)?bankFlow():panel('Bank',link('bank','Importera kontoutdrag','Upload')))+
    panel('Senast bokförda händelser',voucherList(recent),link('accounting','Visa alla'));
};
