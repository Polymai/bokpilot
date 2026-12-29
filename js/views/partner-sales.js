// Supplier statements are evidence. Only persisted voucher and match links count as completed work.
const partnerNames = { benifex: 'Benifex', epassi: 'Epassi' };
function partnerMonth(analysis) {
  const value = String(analysis?.period || '').trim().toLowerCase();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  const [name, year, extra] = value.split(' ');
  const month = months.indexOf(name) + 1;
  if (month && /^\d{4}$/.test(year) && !extra) return year + '-' + String(month).padStart(2,'0');
  return !value ? analysis?.day?.slice(0,7) : '';
}
function partnerRows(docs) {
  const bills = new Map(data('bills').map(x => [x.document_id,x]));
  const reversals = new Set(data('vouchers').map(v => v.correction).filter(Boolean));
  const live = new Set(data('vouchers').filter(v => !v.correction && !reversals.has(v.id)).map(v => v.id));
  const bank = new Map(data('bank_rows').map(b => [b.id,b]));
  const cents = v => Number.isFinite(v) ? Math.round(v*100) : null;
  const [start,end] = period().map(x => x.slice(0,7));
  return docs.map(doc => {
    const a = suggestion(doc.id) || {}, bill = bills.get(doc.id), spec = doc.settlement_spec;
    const hint = [spec && 'Benifex',doc.name,doc.party,bill?.party,bill?.fx?.original?.provider,a.party,a.evidence,a.reason].join(' ');
    const ben = /benifex|benify/i.test(hint), ep = /e-?passi/i.test(hint);
    const provider = ben === ep ? '' : ben ? 'benifex' : 'epassi';
    const month = partnerMonth(a) || (bill?.day || doc.day).slice(0,7);
    const gross = bill?.total ?? spec?.total ?? (a.currency === 'SEK' ? cents(a.total) : null);
    const tax = bill?.tax ?? spec?.tax ?? (a.currency === 'SEK' ? cents(a.tax) : null);
    const fee = spec ? 0 : a.currency === 'SEK' ? cents(a.fee) : null;
    const net = spec?.total ?? (a.currency === 'SEK' ? cents(a.netPayout) : null);
    const ref = spec?.batch || a.reference || bill?.reference;
    const identified = !!provider && !!ref && gross > 0;
    const fees = identified && fee !== null && fee >= 0 && net > 0 && gross-fee === net;
    const rate = bill?.fx?.original?.vat ?? a.vat;
    const vat = identified && tax != null && tax >= 0 && tax < gross &&
      (!!spec || !!bill || ([6,12,25].includes(rate) && tax === Math.round(gross*rate/(100+rate))));
    const receipts = data('settlements').filter(s => bill && s.bill_id === bill.id && live.has(s.voucher_id));
    const direct = doc.voucher_id || bill?.voucher_id;
    const posted = live.has(direct) || (!!bill && bill.paid === bill.total &&
      total(receipts,s => s.amount) === bill.total);
    const ids = new Set([direct,...receipts.map(s=>s.voucher_id)].filter(id => live.has(id)));
    const matches = data('matches').filter(m => ids.has(m.voucher_id) && bank.get(m.bank_id)?.amount > 0 &&
      (m.kind === 'voucher' || (m.kind === 'bill' && m.target === bill?.id)));
    const linked = total(matches,m => m.amount);
    const expected = fees ? net : bill?.kind === 'incoming' && !a.fee && a.kind!=='settlement' ? gross : null;
    const matched = expected > 0 && linked === expected;
    const waiting = !matched && (expected > 0 || !!(bill && bill.paid < bill.total));
    return {doc,provider,month,ref,gross,tax,fee,net,identified,fees,vat,posted,matched,waiting,linked,matches,
      ids,needsSpec:!spec && !bill && selfBillingSummary(doc,a)};
  }).filter(x => x.month >= start && x.month <= end);
}
function partnerMonitoring() {
  const year = profileYear();
  if (!year || !book() || !Object.keys(partnerNames).some(showPartner)) return '';
  const gaps = (currentPeriodChecks() || []).filter(x=>x.kind==='source');
  const enabled = Object.keys(partnerNames).filter(k=>year[k+'_months']);
  const edit = admin() && !year.closed ? btn('watchReports',enabled.length ? 'Ändra bevakning' : 'Välj månader',year.id,'quiet','Settings') : '';
  if (!edit && !enabled.length) return '';
  return '<div class="partner-watch">' + row(
    '<b>' + (enabled.length ? 'Bevakar ' + enabled.map(k=>partnerNames[k]).join(' och ') : 'Vill du få veta om en månadsrapport saknas?') + '</b>', edit) +
    (enabled.length ? '<small>' + (!currentPeriodChecks() ? 'Det gick inte att läsa bevakningen.' :
      gaps.length ? 'Rapport saknas eller saknar tydlig period' : 'Inga luckor hittades bland bevakade, avslutade månader i perioden.') + '</small>' : '') +
    (gaps.length ? row(...gaps.map(g=>badge(partnerNames[g.flow]+' · '+months[Number(g.day.slice(5,7))-1]))) : '') + '</div>';
}
actions.watchReports = id => {
  const y=profileYear();
  if (!admin() || !y || y.closed || y.id!==id) return;
  const fields = Object.entries(partnerNames).filter(([k])=>showPartner(k)).map(([k,label]) =>
    '<fieldset class="watch-months"><legend>'+label+'</legend>' + btn('allMonths','Markera alla',k,'quiet') +
    '<div>'+months.map((m,i)=>'<label><input type="checkbox" name="'+k+'" value="'+i+'" '+
      ((y[k+'_months'] & (1<<i)) ? 'checked' : '')+'>'+m+'</label>').join('')+'</div></fieldset>');
  dialog('Bevaka rapporter · '+y.year,formBox('watchReports',
    '<p>Markera de månader då du väntar en rapport. Saknade rapporter visas i Att göra när månaden är slut.</p>' +
    fields.join('')+'<small>Rapportperioden används i första hand, annars rapportdatumet. En hittad rapport betyder inte att all försäljning är kontrollerad.</small>',
    'Spara bevakning',id));
  const form=$('#modal form');
  form.dataset.company=S.w;
  form.dataset.revision=String(y.profile_revision);
};
actions.allMonths=(key,button)=>{
  const boxes=$$('input[type=checkbox]',button.closest('fieldset'));
  const check=boxes.some(b=>!b.checked);
  for(const b of boxes)b.checked=check;
  button.textContent=check?'Avmarkera alla':'Markera alla';
  delete button.form.dataset.key;
};
forms.watchReports=async (_,form)=>{
  const y=profileYear(),w=S.w;
  if (!admin() || y?.closed || y?.id!==form.dataset.id || w!==form.dataset.company)
    throw Error('Öppna bevakningen på nytt.');
  const mask=k=>new FormData(form).getAll(k).reduce((n,i)=>n|(1<<Number(i)),0);
  await commit('settlement-months',{id:y.id,profile_revision:+form.dataset.revision,
    benifex:mask('benifex'),epassi:mask('epassi')},requestId(form));
};
function partnerSummary(docs) {
  const rows=partnerRows(docs);
  const metrics=[
    ['identified','Försäljning identifierad','Plattform, referens och belopp hittades.'],
    ['vat','Moms kontrollerad','Beloppet stämmer med momssatsen, specifikationen eller registrerad faktura.'],
    ['fees','Avgifter kontrollerade','Försäljning minus angiven avgift stämmer med utbetalningen.'],
    ['matched','Matchat mot banken','Hela beloppet har en sparad koppling till banken.'],
    ['posted','Bokfört','Det finns en verifikation som inte har återförts.'],
    ['waiting','Utbetalning att följa upp','Betalning eller bankbekräftelse återstår.'],
  ];
  const detail = (r,k) => {
    const linkTo = link('review/'+r.doc.id, (partnerNames[r.provider] || 'Okänd kanal')+' · '+(r.ref || r.doc.name));
    const show = n => n==null ? 'Saknas' : money(n);
    const status = {identified:r.identified ? show(r.gross) : 'Kontrollera kanal, belopp eller referens',
      vat:r.vat ? show(r.tax) : 'Kontrollera moms · '+show(r.tax),fees:r.fees ? show(r.fee) : 'Kontrollera avgift · '+show(r.fee),
      matched:r.linked ? money(r.linked)+' kopplat' : 'Ingen bankkoppling',
      posted:r.posted?'Verifikation finns':'Ej bokfört',waiting:show(r.net ?? r.gross)}[k];
    return '<li><div>'+linkTo+'<small>'+esc(r.month)+' · '+esc(status)+'</small></div>'+
      (k==='matched' && r.matches.length ? link('bank','Visa bank') :
        k==='posted' && r.posted ? link('accounting/'+[...r.ids][0],'Verifikation') :
        link('review/'+r.doc.id,r.needsSpec?'Komplettera med Excel':r[k] && k!=='waiting'?'Visa':'Granska'))+'</li>';
  };
  const metric = ([key,title,hint]) => {
    const ok=rows.filter(r=>r[key]), rest=rows.filter(r=>!r[key]);
    const waiting=key==='waiting', items=waiting ? ok : [...rest,...ok];
    return '<details class="check-flow '+((waiting ? ok : rest).length?'is-open':'is-done')+'" data-partner-check="'+key+'">'+
      '<summary><span aria-hidden="true">'+((waiting ? ok : rest).length?'':'✓')+'</span><b>'+title+'</b><small>'+
      ok.length+(waiting?' st':' av '+rows.length)+'</small>'+icon('ChevronRight')+'</summary>'+
      '<div class="check-info"><p>'+hint+'</p><ul>'+items.map(r=>detail(r,key)).join('')+'</ul></div></details>';
  };
  return panel('Periodens rapporter',
    (rows.length ? '<div class="partner-summary">'+metrics.map(metric).join('')+'</div>'+
      '<small>Varje rapport räknas en gång. Öppna en rad för att se underlagen. Belopp från AI är förslag tills de har verifierats.</small>'
      : empty('Inga försäljningsunderlag för vald period.')) + partnerMonitoring(),
    badge(rows.length+' '+(rows.length===1?'rapport':'rapporter')));
}
function partnerDrop() {
  const excel=book() && showPartner('benifex');
  const formats=[showPartner('benifex') && ('Benifex · PDF'+(excel?' och tillhörande Excel-fil':'')),
    showPartner('epassi') && 'Epassi · PDF eller bild',
    ...manualPayments().map(k=>paymentKinds[k][0]+' · PDF eller bild')].filter(Boolean);
  return '<label class="partner-drop" data-drop-sales>'+icon('Upload')+'<strong>Släpp rapporterna här eller välj filer</strong>'+
    '<small>'+(formats.join('<br>')||'PDF eller bild')+'</small>'+
    '<input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png'+(excel? ',.xlsx':'')+'"></label>'+
    '<div class="partner-selected" aria-live="polite"></div>'+
    '<details class="other-checks"><summary>Fotografera eller läs om filerna</summary>'+
    field('camera','Fotografera underlag','','file','accept="image/jpeg,image/png" capture="environment"')+
    '<small>PDF och bilder får vara högst 15 MB per fil.'+(excel?' Benifex-specifikationer får vara högst 5 MB. Behåll Excel-originalen.':'')+'</small></details>'+
    (excel?'<small>Excel läses lokalt. Bara kontrollerade fakturauppgifter sparas i Bokpilot.</small>':'')+
    '<small>PDF och bilder skickas till OpenAI för analys. Ingenting bokförs vid uppladdning.</small>';
}
for(const type of ['dragover','dragleave','drop'])document.addEventListener(type,event=>{
  const zone=event.target.closest?.('[data-drop-sales]');
  if(!zone) return;
  event.preventDefault();
  zone.classList.toggle('over',type==='dragover');
  if(type!=='drop' || !event.dataTransfer.files.length)return;
  const input=$('input',zone);
  input.files=event.dataTransfer.files;
  input.dispatchEvent(new Event('input',{bubbles:true}));
});
inputs.upload=input=>{
  const form=input.form;
  const area=$('.partner-selected',form);
  if(area)area.textContent=[...form.elements.files.files,...form.elements.camera.files].map(f=>f.name).join(' · ');
};
function partnerReceipt() {
  const result=S.partnerImport;
  if (!result || result.workspace!==S.w) return '';
  return '<div class="partner-receipt" role="status"><strong>'+esc(result.title)+'</strong>'+
    result.messages.map(t=>'<div>'+esc(t)+'</div>').join('')+'</div>';
}
async function matchWorkbooks(specs, w, signal) {
  const reports=data('documents').filter(d=>d.status==='pending' && selfBillingSummary(d,suggestion(d.id)));
  const notes=[], batches=new Map();
  let saved=0;
  for(const file of specs){
    signal.throwIfAborted();
    try{
      const workbook=await readBillingWorkbook(file);
      if (w!==S.w) return;
      for(const batch of workbook.batches){
        if(!batches.has(batch))batches.set(batch,[]);
        batches.get(batch).push({file,workbook});
      }
    }catch(error){ notes.push(file.name+' · '+explain(error)); }
  }
  for(const [batch,books] of batches){
    if(w!==S.w)return;
    signal.throwIfAborted();
    const prefix=books.map(x=>x.file.name).join(', ')+' · '+batch+' · ';
    const candidates=reports.filter(d=>suggestion(d.id)?.reference?.trim()===batch);
    if(books.length!==1 || candidates.length!==1){
      notes.push(prefix+(books.length>1 || candidates.length>1 ? 'Flera möjliga filer. Välj en per omgång.' : 'Ingen öppen sammanställning hittades.'));
      continue;
    }
    const doc=candidates[0];
    try{
      const lines=books[0].workbook.read(suggestion(doc.id),company().org);
      if(lines.some(selfBillingDuplicate))throw Error('En liknande faktura finns redan. Kontrollera reskontran.');
      if(doc.settlement_spec){
        const same=doc.settlement_spec.lines.length===lines.length && lines.every((l,i)=>
          Object.entries(doc.settlement_spec.lines[i]).every(([k,v])=>l[k]===v));
        notes.push(prefix+(same?'Redan kontrollerad.':'En annan specifikation finns. Kontrollera originalet.'));
        continue;
      }
      await finance('settlement-spec',{id:doc.id,batch,lines});
      saved++;
      notes.push(prefix+lines.length+(lines.length===1?' faktura kontrollerad.':' fakturor hittade. Granska dem separat före kontering.'));
    }catch(error){ notes.push(prefix+explain(error)); }
  }
  if(w!==S.w || signal.aborted)return;
  if(saved)await refresh();
  return {notes,saved};
}
