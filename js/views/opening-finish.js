// The guide and the final review share one allocation. All amounts are integer öre.
function openingDistribution(d){
  const cash=d.rows.find(r=>r.key==='cash');
  if(!cash || d.answers.cash!=='yes')return null;
  if(d.split)return d.split;
  const old=startReport();
  if(old?.closing?.cash===cash.amount && !old.bank?.gaps && !old.stripe?.gaps &&
    Number.isSafeInteger(old.bank?.balance) && Number.isSafeInteger(old.stripe?.balance))
    return {bank:old.bank.balance,stripe:old.stripe.balance};
  const verified=openingEvidenceFor(cash,d.year).find(e=>Number.isSafeInteger(e.balance));
  return verified?{bank:verified.balance}:{};
}
function openingLines(d){
  const lines=[];
  for(const r of d.rows){
    if(r.key==='cash' && d.answers.cash==='yes' && d.split){
      for(const [key,account,label] of [['bank','1930','Företagskonto'],['stripe','1580','Stripe'],['other','1940','Andra bankkonton']]){
        if(d.split[key])lines.push({...r,account,label,proposedName:label,amount:d.split[key],group:false});
      }
    }else lines.push({...r,group:false});
  }
  return lines;
}
function openingPreview(d){
  const totals={};
  for(const r of openingLines(d))totals[r.account]=(totals[r.account]||0)+r.amount;
  return Object.fromEntries(Object.entries(totals).filter(([,n])=>n));
}
function openingSplitStatus(f){
  const target=Number(f.dataset.id);
  f.querySelector('[data-do=chooseOpening]').hidden=true;
  const split={},result=f.querySelector('output'),save=f.querySelector('[type=submit]');
  save.disabled=true;
  for(const k of ['bank','stripe','other']){
    try{split[k]=ore(f.elements[k].value.trim()||'0');if(split[k]<0)throw Error();}
    catch{result.textContent='Ange belopp i kronor med högst två decimaler.';return;}
  }
  const sum=split.bank+split.stripe+split.other;
  const diff=target-sum;
  const sources=Object.values(split).filter(v=>v>0).length;
  if(!sources)result.textContent='Fyll i saldona den 31 december. Lämna övriga fält tomma.';
  else if(diff){
    f.querySelector('[data-do=chooseOpening]').hidden=false;
    result.textContent=(diff>0?'Återstår att fördela ':'Summan överstiger årsredovisningen med ')+money(Math.abs(diff))+
    (Math.abs(diff)<100?' Årsredovisningen kan vara avrundad. Använd exakta belopp från bokslutet eller importera en SIE-fil.':'');
  }else if(sources<2)result.textContent='Bara ett konto? Ändra i så fall ditt svar ovan.';
  else{
    const verified=openingEvidenceFor({key:'cash',amount:target},S.year).find(e=>e.balance!==undefined);
    if(verified && verified.balance!==split.bank){
      result.textContent='Företagskontot skiljer sig från det sparade kontoutdraget. Kontrollera om saldot ska vara '+money(verified.balance)+'.';
      f.querySelector('[data-do=chooseOpening]').hidden=false;
      return;
    }
    result.textContent='Summan stämmer med årsredovisningen.';
    save.disabled=false;
    return split;
  }
}
inputs.openingSplit=el=>openingSplitStatus(el.form);
changes.openingStatements=async el=>{
  const d=S.openingView,f=el.form;
  if(!currentOpening(d)||!el.files.length)return;
  const {openingStatements}=await import('../api/history.mjs?v=2.17.0');
  const amounts=await openingStatements([...el.files],company().org,d.year);
  if(!currentOpening(d)||!el.isConnected)return;
  for(const [key,n] of Object.entries(amounts))f.elements[key].value=(n/100).toFixed(2).replace('.',',');
  openingSplitStatus(f);
};
forms.openingSplit=async (_p,f)=>{
  const d=S.openingView,saved=storedOpening(),split=openingSplitStatus(f);
  if(!split || !currentOpening(d) || d.answers.cash!=='yes' || d.revision!==saved?.revision)return;
  await persistOpening(d,{...saved.body,split},d.revision);
};
function openingSplitForm(d,cash){
  const parts=openingDistribution(d);
  const unit=(k,title)=>field(k,title,parts[k]?(parts[k]/100).toFixed(2).replace('.',','):'','text','inputmode="decimal" autocomplete="off" placeholder="0,00"');
  return '<section class="opening-question"><strong>Var fanns pengarna den 31 december '+(d.year-1)+'?</strong>'+
    '<small>Fördela '+money(cash.amount)+'. Läs in decemberutdrag från SEB och Stripe eller fyll i saldona nedan.</small>'+
    formBox('openingSplit',field('statements','Kontoutdrag i PDF','','file','accept=".pdf" multiple data-change="openingStatements"')+
      '<div class="opening-amounts">'+unit('bank','Företagskonto')+unit('stripe','Stripe')+unit('other','Andra bankkonton')+'</div>'+
      '<output role="status"></output>'+btn('chooseOpening','Läs in SIE-fil','sie','quiet','Upload'),'Spara fördelning',cash.amount)+'</section>';
}
actions.changeDistribution=()=>{
  const d=S.openingView;
  if(currentOpening(d)){d.editSplit=true;render();}
};
function openingNext(d,current,remaining){
  const cash=d.rows.find(r=>r.key==='cash');
  const distribute=cash && d.answers.cash==='yes' && (!d.split||d.editSplit||remaining.some(q=>q.key==='cash'));
  const info=d.split?'<div class="balance-line"><span>'+openingLines(d).filter(r=>r.key==='cash').map(r=>esc(r.label)+' '+money(r.amount)).join(' · ')+
    '</span>'+btn('changeDistribution','Ändra fördelning','','quiet')+'</div>':'';
  let next='';
  if(!current && distribute)next=openingSplitForm(d,cash);
  else if(!current && remaining.length){
    const q=remaining[0];
    const hint=q.key==='cash'?'Jämför företagskontot med saldot hos till exempel Stripe vid årsskiftet.':
      q.key==='otherLiabilities' && q.answer?.[0]==='personal'?'Kontrollera företagsformen under Mitt företag.':
      'Kontrollera vad beloppet avsåg i förra årets bokslut. Du kan också importera en SIE-fil från din tidigare bokföring.';
    next='<div class="opening-note"><strong>'+esc(q.label)+' · '+money(Math.abs(q.amount))+'</strong><span>'+hint+'</span></div>';
  }
  const blocked=current||remaining.length||distribute;
  return (distribute?'':info)+next+
    (blocked?'<small>Du kan importera fler underlag nu. Slutför här innan du bokför årets första händelse.</small>':
      '<strong>Klart att registrera</strong><small>Kontrollera beloppen i nästa steg. Inget registreras förrän du bekräftar.</small>')+
    row(blocked?'':btn('finishOpening','Slutför och börja med '+d.year,'','primary','ArrowRight'),
      link('dashboard','Fortsätt senare','','button quiet'),btn('chooseOpening','Byt underlag','methods','quiet'));
}
actions.finishOpening=()=>{
  const d=S.openingView;
  if(!currentOpening(d)||d.mode!=='guide'||d.editKey||d.editSplit||openingIssues(d).some(q=>q.needsMore))return;
  const preview=openingPreview(d),issues=openingIssues(d);
  const missing=Object.keys(preview).filter(code=>!data('accounts').some(a=>a.code===code)).length;
  const lines=openingLines(d).map(r=>{
    const answer=issues.find(q=>q.key===r.key)?.answer?.[1];
    return '<div class="balance-line"><span>'+esc(r.label)+(answer && r.key!=='cash'?'<small>'+esc(answer)+'</small>':'')+
      '</span><b>'+money(r.side==='1'?r.amount:-r.amount)+'</b></div>';
  }).join('');
  dialog('Bekräfta beloppen för '+d.year,formBox('confirmOpening','<strong>'+esc(company().name)+' · 1 januari '+d.year+'</strong>'+
    lines+(missing?'<small>Bokpilot lägger också till '+missing+' saknade konton i företagets kontoplan.</small>':'')+
    '<small>Kontrollera även att varje svar gäller hela beloppet. Uppgifterna används i rapporterna och kan inte ändras här efteråt.</small>'+
    '<label class="check"><input type="checkbox" name="verified" required> Beloppen och fördelningen stämmer med bokslutet.</label>',
    'Registrera ingående balanser'));
  const f=$('#modal form');
  f.openingReview={draft:d,preview};
};
forms.confirmOpening=async (p,f)=>{
  const {draft:d,preview}=f.openingReview;
  if(!p.verified || !currentOpening(d) || d.revision!==storedOpening()?.revision || openingIssues(d).some(q=>q.needsMore))
    throw Error('Svaren har ändrats. Öppna guiden igen.');
  await unwrap(db.rpc('finish_opening',{w:d.w,y:d.year,expected:d.revision,preview,k:requestId(f)})
    .abortSignal(AbortSignal.any([S.controller.signal,S.busy.signal,AbortSignal.timeout(45000)])));
  if(S.w!==d.w)return;
  await refresh();
  if(S.w!==d.w || S.year!==d.year)return;
  const actual=data('openings').filter(o=>o.year===d.year);
  if(actual.length!==Object.keys(preview).length || actual.some(o=>preview[o.account]!==o.amount))
    throw Error('Kunde inte bekräfta saldona. Ladda om sidan innan du fortsätter.');
  $('#modal').close();
  S.openingView=null;
  go('dashboard');
  notify('Ingående balanser för '+d.year+' är registrerade.');
};
