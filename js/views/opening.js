// Opening balances belong to one company and one year. Files and drafts stay temporary.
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
  const draft=S.openingView;
  const mode=draft?.w===S.w && draft.year===year ? draft.mode : '';
  const choice=(id,ic,title,sub)=>'<button type="button" class="opening-choice" data-do="chooseOpening" data-id="'+id+'">'+
    icon(ic)+'<span><strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small></span>'+icon('ChevronRight')+'</button>';
  const list=choice('sie','Upload','Importera SIE-fil','Från tidigare bokföring.')+
    choice('pdf','Sparkles','Läs in årsredovisning med AI','Få kontoförslag från en PDF.')+
    choice('manual','Pencil','Ange manuellt','Fyll i belopp per konto.');
  let body='';
  if(current.length)body=table(['Konto','Saldo'],current.map(o=>[link('reports/ledger/'+o.account,o.account+' · '+(data('accounts').find(a=>a.code===o.account)?.name||'')),numberCell(o.amount)]));
  else if(!book())body=empty('Inga registrerade saldon.');
  else if(lock)body=empty(lock);
  else if(mode){
    body=btn('chooseOpening','Tillbaka','','quiet','ArrowLeft');
    if(mode==='sie')body+=formBox('openingSie',field('file','SIE-fil för '+(year-1)+' eller '+year,'','file','accept=".se,.si,.sie,.se1,.se2,.se3,.se4" required')+
      '<small>Endast saldon läses in. Filen stannar på datorn.</small>','Kontrollera fil');
    if(mode==='pdf')body+=(review?row(btn('openingSaved','Använd sparade belopp','','','Sparkles')):'')+
      formBox('openingPdf',field('statement','Årsredovisning för '+(year-1),'','file','accept=".pdf" required')+
        '<small>PDF med en beloppskolumn i hela kronor. Bara posternas namn och kontoplanen delas med OpenAI.</small>','Läs in och föreslå konton');
    if(mode==='review')body+=openingReview(draft);
  } else body='<div class="opening-list">'+list+'</div>';
  if(proof && mode!=='review')body+='<details class="opening-source"><summary>Visa underlag från '+(year-1)+'</summary>'+proof+'</details>';
  return '<div class="opening-settings">'+row(link('settings','Mitt företag','ArrowLeft'))+
    panel('Ingående balanser '+year,body,badge(current.length?'Registrerade':lock?'Låst':review?'Förslag · ej bokfört':'Ej registrerade'))+
    row(link('periods','Perioder och låsning','ArrowUpRight'),book()?btn('year','Lägg till år','','quiet','Plus'):'')+'</div>';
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
function openingReview(d){
  const pending=d.rows.filter(r=>!r.account).length;
  return '<div class="balance-review"><div class="row">'+badge(d.source)+
    '<strong>'+esc(pending?pending+' rader saknar konto':'Kontrollera saldona')+'</strong></div>'+
    (d.warning?'<p role="status">'+esc(d.warning)+'</p>':'')+
    d.rows.map(r=>'<div class="balance-line"><span>'+esc(r.label)+'<small>'+esc(r.account?r.account+' · '+data('accounts').find(x=>x.code===r.account)?.name:'Välj konto vid granskning')+'</small></span><b>'+money(r.amount)+'</b></div>').join('')+
    '<small>Plus är debet, minus är kredit. Inget har sparats.</small>'+
    row(btn('reviewOpening','Granska och fördela','','primary'))+'</div>';
}
actions.reviewOpening=()=>{
  const d=S.openingView;
  if(currentOpening(d) && d.mode==='review')showJournal('opening',d.rows);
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
forms.openingSie=async p=>{
  const d=S.openingView;
  if(!currentOpening(d))return;
  if(p.file.size>6000000)throw Error('Max 6 MB.');
  const signal=S.busy.signal;
  const text=await p.file.text();
  signal.throwIfAborted();
  if(!currentOpening(d))return;
  const rows=sieBalances(text,d.year,company().org,data('accounts'));
  S.openingView={...d,mode:'review',source:'SIE',rows};
  render();
};
async function readOpeningRows(d,rows){
  if(!currentOpening(d))return;
  if(!rows.length || total(rows,x=>x.amount)!==0)throw Error('Kontrollera beloppen i årsredovisningen.');
  $('#busy strong').textContent='Föreslår konton för '+rows.length+' balansposter…';
  const signal=S.busy.signal;
  let warning='',source='AI-förslag';
  try{
    const reply=await edge('opening-accounts',{labels:rows.map(x=>x.label)});
    if(signal.aborted || !currentOpening(d))return;
    if(!Array.isArray(reply.accounts)||reply.accounts.length!==rows.length)throw Error('Kontoförslag saknas.');
    rows=rows.map((r,i)=>{
      const code=reply.accounts[i];
      const valid=typeof code==='string' && code.startsWith(r.side) && data('accounts').some(a=>a.code===code) &&
        reply.accounts.filter(x=>x===code).length===1 && !r.group;
      return {...r,account:valid?code:''};
    });
  }catch(e){
    if(!currentOpening(d) || signal.aborted)return;
    source='PDF';warning='AI-förslag saknas. Beloppen är inlästa och du kan välja konton själv.';
  }
  S.openingView={...d,mode:'review',source,warning,rows};
  render();
}
forms.openingPdf=async p=>{
  const d=S.openingView, org=company().org, signal=S.busy.signal;
  if(!currentOpening(d))return;
  const {annualRows}=await import('../api/history.mjs?v=2.15.0');
  signal.throwIfAborted();
  const rows=await annualRows(p.statement,org,d.year);
  signal.throwIfAborted();
  await readOpeningRows(d,rows);
};
actions.openingSaved=async()=>{
  const d=S.openingView, saved=startReport(), signal=S.busy.signal;
  if(!currentOpening(d)||!openingEvidence(saved).includes('data-opening-evidence'))return;
  const {savedRows}=await import('../api/history.mjs?v=2.15.0');
  signal.throwIfAborted();
  await readOpeningRows(d,savedRows(saved.openingDraft.amounts));
};
