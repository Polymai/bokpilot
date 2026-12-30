// Opening balances belong to one company and one year. The PDF stays on this device.
function openingLock(){
  const y=data('years').find(r=>r.year===S.year);
  if(!y || y.closed || data('periods').some(r=>r.month===S.year+'-01' && r.locked)) return 'Perioden är stängd.';
  if(data('openings').some(r=>r.year===S.year))return 'Registrerade';
  if(data('years').some(r=>r.year<S.year))return 'Saldona förs över från föregående räkenskapsår.';
  if(data('vouchers').some(r=>r.year===S.year))return 'Året har redan verifikationer. Ingående balanser är låsta.';
  return '';
}
function openingSettings(){
  const year=S.year, lock=openingLock(), saved=book() && startReport();
  const proof=saved ? openingEvidence(saved) : '';
  const review=proof.includes('data-opening-evidence');
  const current=data('openings').filter(o=>o.year===year);
  const previous=storedOpening();
  if(previous && (!S.openingView || S.openingView.w!==S.w || S.openingView.year!==year ||
      (S.openingView.mode==='guide' && S.openingView.revision!==previous.revision)))S.openingView=resumeOpening(previous);
  if(!previous && S.openingView?.mode==='guide')S.openingView=null;
  const draft=S.openingView;
  const mode=draft?.w===S.w && draft.year===year ? draft.mode : '';
  const choice=(id,ic,title,sub)=>'<button type="button" class="opening-choice" data-do="chooseOpening" data-id="'+id+'">'+
    icon(ic)+'<span><strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small></span>'+icon('ChevronRight')+'</button>';
  const list=choice('sie','Upload','Importera SIE-fil','För över saldon till 1 januari '+year+'.')+
    choice('pdf','Sparkles','Läs in årsredovisning med AI','Läs in belopp och svara på enkla frågor.')+
    choice('manual','Pencil','Ange manuellt','Fyll i belopp per konto.');
  let body='';
  if(current.length)body='<small>De här beloppen används i bokföringen från 1 januari '+year+'.</small>'+table(['Konto','Saldo'],current.map(o=>[link('reports/ledger/'+o.account,o.account+' · '+(data('accounts').find(a=>a.code===o.account)?.name||'')),numberCell(o.amount)]));
  else if(!book())body=empty('Inga registrerade saldon.');
  else if(lock)body=empty(lock)+(previous?guideOpening(resumeOpening(previous),true):'');
  else if(mode==='guide')body=guideOpening(draft);
  else if(mode==='methods')body=btn('chooseOpening','Tillbaka till sparade svar','','quiet','ArrowLeft')+'<div class="opening-list">'+list+'</div>';
  else if(mode){
    body=btn('chooseOpening','Tillbaka','','quiet','ArrowLeft');
    if(mode==='sie')body+=formBox('openingSie',field('file','SIE-fil för '+(year-1)+' eller '+year,'','file','accept=".se,.si,.sie,.se1,.se2,.se3,.se4" required')+
      '<small>Endast saldon läses in. Filen stannar på datorn.</small>','Kontrollera fil');
    if(mode==='pdf')body+=(review?row(btn('openingSaved','Använd sparade belopp','','','Sparkles')):'')+
      formBox('openingPdf',field('statement','Årsredovisning för '+(year-1),'','file','accept=".pdf" required')+
        '<small>PDF:en stannar på datorn. OpenAI får posternas namn och kontoplanen. Belopp, förslag och svar sparas för företaget.</small>','Läs in årsredovisning');
    if(mode==='review')body+=openingReview(draft);
  } else body='<div class="opening-list">'+list+'</div>';
  if(proof && mode!=='review' && mode!=='guide')body+='<details class="opening-source"><summary>Visa underlag från '+(year-1)+'</summary>'+proof+'</details>';
  return '<div class="opening-settings">'+row(link('settings','Mitt företag','ArrowLeft'))+
    (current.length?sieReportPanel():'')+panel('Ingående balanser '+year,body,badge(current.length?'Registrerade':lock?'Låst':mode==='guide'?'Sparat · Inget bokfört':mode==='review'?'Ej bokfört':review?'Förslag · ej bokfört':'Ej registrerade'))+'</div>';
}
actions.chooseOpening=mode=>{
  if(!book() || openingLock())throw Error('Kontrollera behörighet och räkenskapsår.');
  if(mode==='manual')return showJournal('opening');
  S.openingView=mode?{mode,w:S.w,year:S.year}:null;
  render();
};
function currentOpening(d){
  return d && d===S.openingView && d.year===S.year && d.w===S.w && book() && !openingLock() && S.page==='settings' && S.param==='years';
}
// Generic suggestions for supported statement lines. Never infer a specific creditor from a total.
const statementAccounts = {
  cash:['1930','Företagskonto',/^19[34]/],
  receivables:['1510','Kundfordringar',/^151[01]$/],
  shareCapital:['2081','Aktiekapital'], result:['2099','Årets resultat'],
  taxLiabilities:['2510','Skatteskulder'], otherLiabilities:['2890','Övriga kortfristiga skulder'],
  accruals:['2990','Upplupna kostnader och förutbetalda intäkter'],
  suppliers:['2440','Leverantörsskulder'], retained:['2091','Balanserat resultat'],
  otherReceivables:['1680','Övriga kortfristiga fordringar'],
  prepaid:['1790','Förutbetalda kostnader och upplupna intäkter'],
  equipment:['1220','Inventarier'], stock:['1460','Lager av handelsvaror',/^(1450|1460)$/],
  loans:['2350','Långfristiga lån från kreditinstitut',/^(2350|2410)$/]
};
function statementProposal(r,code,accounts,form){
  const [fallback,name,alternatives]=r.key==='result' && form==='sole'
    ? ['2019','Årets resultat EF'] : statementAccounts[r.key];
  const suggested=typeof code==='string' && /^[12]\d{3}$/.test(code) &&
    (fallback===code || alternatives?.test(code)) && accounts.some(a=>a.code===code);
  return {...r,account:suggested?code:fallback,proposedName:name,standard:!suggested};
}
function openingReview(d,locked=false){
  const accounts=data('accounts'), guide=d.mode==='guide', groups=guide?openingIssues(d).filter(q=>q.needsMore).length:0;
  const lines=guide?openingLines(d):d.rows;
  return '<div class="balance-review"><div class="row">'+badge(d.source)+
    '<strong>'+esc(groups?groups+(groups===1?' del återstår':' delar återstår'):guide?'Dina kontoförslag':'Kontrollera saldona')+'</strong></div>'+
    (d.warning?'<p role="status">'+esc(d.warning)+'</p>':'')+
    lines.map(r=>{
      const match=accounts.find(a=>a.code===r.account);
      const add=!locked && !match && r.proposedName && !(guide && r.key==='cash' && d.split) ? btn('addOpeningAccount','Lägg till konto '+r.account,r.account,'quiet','Plus'):'';
      return '<div class="balance-line"><span>'+esc(r.label)+
        '<small>'+esc(r.account+' · '+(match?.name||r.proposedName||r.label))+'</small>'+add+
        '</span><b>'+money(r.amount)+'</b></div>';
    }).join('')+
    '<small>Plus är debet, minus är kredit. Inget har bokförts.</small>'+
    (locked?'':row(btn('reviewOpening',guide?'Redigera manuellt':'Granska och fördela','',guide?'quiet':'primary')))+'</div>';
}
actions.addOpeningAccount=async (code,el)=>{
  const d=S.openingView;
  if(!currentOpening(d) || !['review','guide'].includes(d.mode))return;
  const r=d.rows.find(x=>x.account===code && x.proposedName);
  if(!r || data('accounts').some(a=>a.code===code))return;
  const form=data('years').find(y=>y.year===d.year)?.legal_form;
  const proposal=guidedProposal(statementProposal(r,null,[],form),d.answers||{},form);
  if(code!==proposal.account || r.proposedName!==proposal.proposedName)throw Error('Kontrollera kontoförslaget.');
  await commit('account',{code,name:proposal.proposedName,vat_code:''},requestId(el));
};
actions.reviewOpening=()=>{
  const d=S.openingView;
  if(currentOpening(d) && ['review','guide'].includes(d.mode))showJournal('opening',(d.mode==='guide'?openingLines(d):d.rows).map(r=>({
    ...r, missing:!data('accounts').some(a=>a.code===r.account)
  })));
};
function sieBalances(text,year,org,accounts){
  // Read only numeric fields. They have the same representation in PC8 and UTF-8.
  const lines=text.split(/\r\n?|\n/).map(x=>x.trim().split(/\s+/).map(v=>v.replace(/^"([^"]*)"$/,'$1')));
  const records=tag=>lines.filter(x=>x[0]===tag);
  const ids=records('#ORGNR'), types=records('#SIETYP'), years=records('#RAR').filter(x=>x[1]==='0');
  if(ids.length!==1 || !/^\d{6}-?\d{4}$/.test(ids[0][1]) || ids[0][1].replace('-','')!==org.replace('-',''))
    throw Error('Kontrollera organisationsnumret i SIE-filen.');
  if(types.length!==1 || !/^[1-4]$/.test(types[0][1]) || records('#VALUTA').some(x=>x[1]!=='SEK'))
    throw Error('Välj en SIE-fil i svenska kronor.');
  const [, ,start,end]=years[0]||[], previous=end===(year-1)+'1231';
  if(years.length!==1 || !/^\d{8}$/.test(start) || start>end ||
    (!previous && (start!==year+'0101' || end!==year+'1231')))
    throw Error('Välj bokslutet för '+(year-1)+' eller ingående balanser för '+year+'.');
  const tag=previous?'#UB':'#IB';
  const used=new Set();
  const rows=records(tag).filter(x=>x[1]==='0').map(([, ,account,value])=>{
    if(!/^[12]\d{3}$/.test(account)||used.has(account)||!/^[-+]?\d+(?:\.\d{1,2})?$/.test(value))
      throw Error('Kontrollera saldoraderna i SIE-filen.');
    used.add(account);
    const amount=Math.round(Number(value)*100), label=accounts.find(a=>a.code===account)?.name;
    if(!Number.isSafeInteger(amount))throw Error('Ogiltigt belopp.');
    if(amount && !label)throw Error('Konto '+account+' saknas i kontoplanen.');
    return {account,amount,label};
  }).filter(x=>x.amount);
  if(!rows.length || total(rows,x=>x.amount)!==0)throw Error('Saldon saknas eller balanserar inte.');
  return rows;
}
forms.openingSie=async p=>checkSieFile(async()=>{
  const d=S.openingView;
  if(!currentOpening(d))return;
  if(p.file.size>6000000)throw Error('Max 6 MB.');
  const signal=S.busy.signal;
  const text=await readSieSource(p.file);
  signal.throwIfAborted();
  if(!currentOpening(d))return;
  previousSie(text,true);
});
async function readOpeningRows(d,rows,hash,replaceRevision){
  if(!currentOpening(d) || S.busy.signal.aborted)return;
  const prior=storedOpening();
  if(prior?.body.source===hash){S.openingView=resumeOpening(prior);render();return;}
  if(prior && replaceRevision===undefined)return confirmAction('Byt årsredovisning',
    'Sparade belopp, förslag och svar för '+d.year+' ersätts. Ingen bokföring ändras.',async()=>{
      $('#modal').close();
      await readOpeningRows(d,rows,hash,prior.revision);
    });
  if(!rows.length || total(rows,x=>x.amount)!==0)throw Error('Kontrollera beloppen i årsredovisningen.');
  $('#busy strong').textContent='Föreslår konton för '+rows.length+' balansposter…';
  const signal=S.busy.signal;
  let codes=[];
  try{
    const reply=await edge('opening-accounts',{labels:rows.map(x=>x.label)});
    if(Array.isArray(reply.accounts) && reply.accounts.length===rows.length)codes=reply.accounts;
  }catch{ /* Local suggestions remain available without a provider. */ }
  if(!currentOpening(d) || signal.aborted)return;
  const accounts=data('accounts'), form=data('years').find(y=>y.year===d.year)?.legal_form;
  rows=rows.map((r,i)=>statementProposal(r,codes[i],accounts,form));
  await persistOpening(d,{source:hash,answers:{},rows:rows.map(({key,amount,account,standard})=>
    ({key,amount,account,standard}))},replaceRevision??0);
}
forms.openingPdf=async p=>{
  const d=S.openingView, org=company().org, signal=S.busy.signal;
  if(!currentOpening(d))return;
  const {annualRows}=await import('../api/history.mjs?v=2.17.0');
  signal.throwIfAborted();
  const rows=await annualRows(p.statement,org,d.year);
  signal.throwIfAborted();
  await readOpeningRows(d,rows,await hashBytes(await p.statement.arrayBuffer()));
};
actions.openingSaved=async()=>{
  const d=S.openingView, saved=startReport(), signal=S.busy.signal;
  if(!currentOpening(d)||!openingEvidence(saved).includes('data-opening-evidence'))return;
  const {savedRows}=await import('../api/history.mjs?v=2.15.2');
  signal.throwIfAborted();
  await readOpeningRows(d,savedRows(saved.openingDraft.amounts),await hashBytes(new TextEncoder().encode(JSON.stringify(saved.openingDraft.amounts))));
};
