// A year-end draft is separate from the ledger. Re-evaluate the evidence on every refresh.
const openingQuestions = {
  cash: ['Pengar vid årsskiftet','Hade företaget pengar på fler konton än företagskontot?',
    [['yes','Ja'],['no','Nej']], 'Räkna även pengar som fanns kvar hos till exempel Stripe.'],
  otherLiabilities: ['Andra skulder','Vad gällde skulden vid årsskiftet?',
    [['personal','Jag som ägare hade lagt ut pengarna'],['supplier','Obetalda leverantörsfakturor'],['other','Annat eller flera saker']]],
  accruals: ['Betalningar över årsskiftet','Vad avsåg beloppet?',
    [['expense','En kostnad för det gamla året'],['advance','En kund betalade i förskott'],['mixed','Både och']]],
  otherReceivables: ['Andra pengar att få tillbaka','Gällde hela beloppet en enda fordran?'],
  prepaid: ['Förskott och intäkter','Hade företaget betalat i förskott för något som gällde nästa år?'],
  equipment: ['Utrustning','Gällde beloppet flera inköp av utrustning?'],
  stock: ['Varor i lager','Var allt i lagret inköpt för att säljas vidare?'],
  loans: ['Lån','Skulle hela lånet betalas tillbaka inom ett år?']
};
function storedOpening(){
  if(!book() || data('openings').some(o=>o.year===S.year))return;
  return data('opening_drafts').find(x=>x.workspace_id===S.w && x.year===S.year);
}
function resumeOpening(saved){
  const {source,rows,answers}=saved.body;
  const form=data('years').find(y=>y.year===saved.year)?.legal_form;
  const normalized=rows.map(({key,amount,account,standard})=>{
    const group=Object.hasOwn(openingQuestions,key);
    const label=group?openingQuestions[key][0]:statementAccounts[key][1];
    const r=statementProposal({key,amount,label,group,side:statementAccounts[key][0][0]},account,data('accounts'),form);
    return guidedProposal({...r,standard:standard || r.standard},answers,form);
  });
  const defaults=normalized.filter(x=>x.standard).length;
  return {w:saved.workspace_id,year:saved.year,mode:'guide',hash:source,revision:saved.revision,rows:normalized,answers,split:saved.body.split,
    source:defaults===rows.length?'Standardförslag':defaults?'AI- och standardförslag':'AI-förslag'};
}
function openingEvidenceFor(row,year){
  const amount=Math.abs(row.amount), end=(year-1)+'-12-31', first=year+'-01-01';
  const evidence=[];
  if(row.key==='cash'){
    const recent=data('bank_rows').filter(b=>b.workspace_id===S.w && b.currency==='SEK' &&
      b.day>=year-1+'-12-01' && b.day<=year+'-01-31' && Number.isSafeInteger(b.balance));
    const bank=recent.filter(b=>[end,first].includes(b.day));
    const last=bank.filter(b=>b.day===end), next=bank.filter(b=>b.day===first);
    const values=[last.length===1 && Number.isSafeInteger(last[0].balance)?last[0].balance:null,
      next.length===1 && Number.isSafeInteger(next[0].balance)?next[0].balance-next[0].amount:null].filter(v=>v!==null);
    if(values.length && new Set(values).size===1){
      const diff=row.amount-values[0];
      evidence.push({text:'Kontoutdraget tyder på '+money(values[0])+' vid årsskiftet. '+
        (diff?'Skillnad mot årsredovisningen: '+money(Math.abs(diff))+'.':'Det stämmer med beloppet i årsredovisningen.'),
        balance:values[0],path:'bank/'+(last.length===1?last[0]:next[0]).id, conflict:Math.abs(diff)>=50});
    }else if(bank.length)evidence.push({text:'Bankraderna visar inget entydigt saldo vid årsskiftet.',path:'bank',conflict:true});
    if(!bank.length && recent.length){
      const day=recent.filter(b=>b.day>=first).map(b=>b.day).sort()[0] || recent.map(b=>b.day).sort().at(-1);
      const near=recent.filter(b=>b.day===day);
      evidence.push({text:near.length===1?'Saldo på utdraget den '+day+': '+money(near[0].balance)+'. Det visar inte säkert saldot vid årsskiftet.':
        'Det finns ett kontoutdrag nära årsskiftet. Kontrollera saldot den 31 december.',path:'bank',conflict:true});
    }
    const old=startReport();
    if(old?.closing?.cash===row.amount && !old.bank?.gaps && !old.stripe?.gaps &&
      Number.isSafeInteger(old.bank?.balance) && Number.isSafeInteger(old.stripe?.balance) &&
      Math.round((old.bank.balance+old.stripe.balance)/100)*100===row.amount && old.stripe.balance!==0)
      evidence.push({text:'Tidigare utdrag visar '+money(old.bank.balance)+' på banken och '+money(old.stripe.balance)+' hos Stripe.',conflict:true});
  }
  if(['otherLiabilities','accruals','prepaid','equipment','stock','loans','otherReceivables'].includes(row.key)){
    const bills=data('bills').filter(b=>b.workspace_id===S.w && b.day<=end && b.day>=year-1+'-01-01' &&
      b.total-b.paid===amount && !b.fx && b.document_id && ['otherLiabilities','accruals'].includes(row.key));
    for(const bill of bills.slice(0,2))evidence.push({text:'En obetald faktura från '+bill.day+' har samma belopp.',
      path:'review/'+bill.document_id});
    const checked=new Set(bills.map(b=>b.document_id));
    for(const doc of data('documents')){
      if(doc.workspace_id!==S.w || doc.status!=='pending' || checked.has(doc.id) || evidence.length>=2)continue;
      const a=suggestion(doc.id), day=a?.date||a?.day||doc.day;
      if(a?.currency==='SEK' && day>=year-1+'-01-01' && day<=year+'-01-31' && Math.round(a.total*100)===amount)
        evidence.push({text:'Ett underlag från '+day+' har samma belopp. Kontrollera om det hör hit.',path:'review/'+doc.id});
    }
  }
  return evidence;
}
function openingIssues(d){
  return d.rows.filter(r=>r.group).map(r=>{
    const [label,question,options,help]=openingQuestions[r.key];
    const choices=[...(options||[['yes','Ja'],['no','Nej']]),['unknown','Vet inte']];
    const answer=choices.find(([id])=>id===d.answers[r.key]);
    const evidence=openingEvidenceFor(r,d.year);
    const needsMore=!answer || (r.key==='otherLiabilities' && answer[0]==='personal' && r.account!=='2893') || (r.key==='loans' && answer[0]==='no') || ['unknown','mixed','other'].includes(answer[0]) ||
      (r.key==='cash' && (answer[0]==='yes' ? !d.split || evidence.some(x=>x.balance!==undefined && x.balance!==d.split.bank) : evidence.some(x=>x.conflict))) ||
      (['equipment','otherReceivables','stock','prepaid'].includes(r.key) && answer[0]===(r.key==='equipment'?'yes':'no'));
    return {...r,label,question,choices,help,answer,evidence,needsMore};
  });
}
function openingReminder(){
  const saved=storedOpening();
  if(!saved)return '';
  const issues=openingIssues(resumeOpening(saved)).filter(q=>q.needsMore);
  const hits=issues.filter(q=>q.evidence.length).length;
  if(issues.length===1 && issues[0].key==='cash' && issues[0].answer?.[0]==='yes')
    return 'Kontrollera fördelningen mellan kontona · Inte bokfört';
  return (issues.length ? issues.length===1?'1 fråga kvar':issues.length+' frågor kvar' : 'Svaren är sparade')+
    (hits?' · Underlag att kontrollera':'')+' · Inte bokfört';
}
function openingReportNote(){
  const status=openingReminder();
  if(!status)return '';
  const open=openingIssues(resumeOpening(storedOpening())).filter(q=>q.needsMore);
  return '<div class="opening-note">'+link('settings/years','Vid årets början · '+S.year,'ArrowUpRight')+
    '<small>'+esc(status)+'</small>'+(open.length?'<ul>'+open.map(q=>'<li>'+esc(q.label)+' · '+money(Math.abs(q.amount))+'</li>').join('')+'</ul>':'')+
    '<small>Beloppen ingår ännu inte i bokföringen. '+(openingLock()?'Året är låst för ändringar av startbeloppen.':'Lägg in dem innan du bokför årets första händelse.')+'</small></div>';
}

function guidedProposal(r,answers,form){
  const choice=answers[r.key];
  let proposal;
  if(r.key==='otherLiabilities' && choice==='personal' && form==='ab')proposal=['2893','Skuld till närstående'];
  if(r.key==='otherLiabilities' && choice==='supplier')proposal=['2440','Leverantörsskulder'];
  if(r.key==='accruals' && choice==='advance')proposal=['2970','Förutbetalda intäkter'];
  if(r.key==='cash' && choice==='no')proposal=['1930','Företagskonto'];
  if(r.key==='stock' && choice==='yes')proposal=['1460','Lager av handelsvaror'];
  if(r.key==='loans' && choice==='yes')proposal=['2410','Kortfristiga låneskulder till kreditinstitut'];
  return proposal?{...r,account:proposal[0],proposedName:proposal[1],standard:true}:r;
}
async function persistOpening(d,payload,expected){
  if(!currentOpening(d))return;
  const signal=AbortSignal.any([S.controller.signal,S.busy.signal,AbortSignal.timeout(30000)]);
  const saved=await unwrap(db.rpc('save_opening_draft',{w:d.w,y:d.year,expected,payload}).abortSignal(signal));
  if(signal.aborted || S.w!==d.w || !book())return;
  if(!saved || saved.workspace_id!==d.w || saved.year!==d.year)throw Error('Kunde inte bekräfta att uppgifterna sparades.');
  S.data.opening_drafts=[...data('opening_drafts').filter(x=>x.year!==d.year),saved];
  if(currentOpening(d)){
    S.openingView=resumeOpening(saved);
    $('#notice').hidden=true;
    render();
  }
}
actions.editOpening=key=>{
  const d=S.openingView;
  if(!currentOpening(d) || d.mode!=='guide')return;
  d.editKey=key;
  render();
  $('.opening-question')?.focus();
};
actions.answerOpening=async id=>{
  const d=S.openingView, saved=storedOpening(), [key,answer]=id.split(':');
  if(!currentOpening(d) || d.mode!=='guide' || !saved || d.revision!==saved.revision)return;
  const q=openingIssues(d).find(r=>r.key===key);
  if(!q?.choices.some(([choice])=>answer===choice))return;
  const payload={...saved.body,answers:{...d.answers,[key]:answer}};
  if(key==='cash' && answer!=='yes')delete payload.split;
  await persistOpening(d,payload,d.revision);
  $('.opening-question')?.focus();
};
function guideOpening(d,locked=false){
  const issues=openingIssues(d), remaining=issues.filter(x=>x.needsMore);
  const current=!locked && (issues.find(x=>x.key===d.editKey) || issues.find(x=>!x.answer));
  const evidence=q=>q.evidence.map(e=>'<small>'+esc(e.text)+' '+(e.path?link(e.path,'Visa underlag','ArrowUpRight'):'')+'</small>').join('');
  const question=current?'<section class="opening-question" aria-live="polite" tabindex="-1">'+
    '<small>Fråga '+(issues.indexOf(current)+1)+' av '+issues.length+'</small>'+
    '<strong>'+esc(current.label)+' · '+money(Math.abs(current.amount))+'</strong>'+
    '<p>'+esc(current.question)+'</p>'+(current.help?'<small>'+esc(current.help)+'</small>':'')+evidence(current)+
    row(...current.choices.map(([id,text])=>btn('answerOpening',text,current.key+':'+id,current.answer?.[0]===id?'primary':'')))+
    '</section>':'';
  const answered=issues.filter(q=>q!==current && (q.answer || locked));
  const summary=answered.length?'<div class="opening-answers">'+answered.map(q=>
    '<div class="balance-line"><span>'+esc(q.label)+' · '+money(Math.abs(q.amount))+
    '<small>'+esc(q.answer?.[1]||'Ej besvarad')+(q.needsMore?(q.key==='cash' && q.answer?.[0]==='yes'?' · Kontrollera saldona':' · Behöver följas upp'):'')+'</small>'+evidence(q)+'</span>'+
    (locked?'':btn('editOpening','Ändra svar',q.key,'quiet'))+'</div>').join('')+'</div>':'';
  const names={receivables:'Pengar att få från kunder',suppliers:'Obetalda leverantörsfakturor',taxLiabilities:'Skatt att betala',
    retained:'Sparat resultat från tidigare år',shareCapital:'Aktiekapital',result:'Årets resultat'};
  const amounts='<details class="opening-totals"><summary>Visa alla '+d.rows.length+' belopp</summary>'+
    d.rows.map(r=>'<div class="balance-line"><span>'+esc(names[r.key]||r.label)+'</span><b>'+
      money(r.side==='1'?r.amount:-r.amount)+'</b></div>').join('')+'</details>';
  if(!locked && !current && d.answers.cash==='yes')queueMicrotask(()=>{
    const form=$('form[data-form=openingSplit]');
    if(form && currentOpening(d))openingSplitStatus(form);
  });
  return '<div class="opening-guide">'+
    '<div><strong>Årsredovisning '+(d.year-1)+'</strong><small>'+d.rows.length+' belopp inlästa. Summorna stämmer överens, '+
      money(total(d.rows.filter(x=>x.side==='1'),x=>x.amount))+'.</small></div>'+
    amounts+question+summary+
    (locked?'':openingNext(d,current,remaining))+
    '<details class="opening-advanced"><summary>Avancerat · Kontoförslag</summary>'+
    (remaining.length?'<small>Kontrollera de öppna frågorna och fördela beloppen innan du registrerar dem.</small>':'')+
    openingReview(d,locked)+'</details></div>';
}
