// Parse locally. Saving journal details is a separate choice from carrying forward balances.
async function readSieSource(file) {
  if (!file?.size || file.size > 6000000) throw Error('Välj en SIE-fil på högst 6 MB.');
  const signal=S.busy.signal, bytes=new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const text=new TextDecoder().decode(bytes);
  if (!/^\s*#FORMAT\s+"?PC8"?\s*$/im.test(text)) return text;
  const high='ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  return new TextDecoder('latin1').decode(bytes).replace(/[\u0080-\uffff]/g,(_,i)=>high[bytes[i]-128]);
}
function sieSourceAccounts(text) {
  const names=new Map();
  for(const [,code,value] of text.matchAll(/^[ \t]*#KONTO[ \t]+([1-8]\d{3})[ \t]+([^\r\n]+)/gm)){
    const label=value.trim().replace(/^"(.*)"$/,'$1').replace(/\\"/g,'"').trim();
    if(!label || label.length>200 || /[\u0000-\u001f]/.test(label) || names.has(code))
      throw Error('Kontrollera kontonamnet för '+code+' i filen.');
    names.set(code,label);
  }
  return names;
}
function openingAccounts(text){
  return [...data('accounts'),...[...sieSourceAccounts(text)].map(([code,name])=>({code,name})),
    ...Object.entries(bas2026).filter(([,names])=>names.length===1).map(([code,names])=>({code,name:names[0]}))];
}
function previousSie(text,openingOnly=false) {
  const year=S.year, prev=year-1;
  const period=/^[ \t]*#RAR[ \t]+"?0"?[ \t]+"?(\d{8})"?[ \t]+"?(\d{8})"?(?=\s|$)/m.exec(text);
  if(!period)throw Error('Filen saknar räkenskapsår. Välj en SIE-fil från bokföringsprogrammet.');
  const [,start,end]=period;
  const current=start===year+'0101' && end===year+'1231';
  if(current && !openingOnly)return false;
  if(!current && end!==prev+'1231')throw Error('För '+year+' behöver du bokslutet för '+prev+' eller bokföringen för '+year+'.');
  const iso=start.slice(0,4)+'-'+start.slice(4,6)+'-'+start.slice(6);
  if(!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0,10)!==iso ||
      /^[ \t]*#FLAGGA[ \t]+"?1\b/m.test(text))throw Error('Kontrollera att bokslutsfilen är komplett.');
  if(!book())throw Error('Du behöver bokföringsbehörighet.');
  const lock=openingLock();
  if(lock)throw Error(lock==='Registrerade'?'Saldona för '+year+' är redan registrerade.':lock);
  const names=sieSourceAccounts(text), org=company().org, existing=new Map(data('accounts').map(a=>[a.code,a.name]));
  const rows=sieBalances(text,year,org,openingAccounts(text));
  const missing=rows.filter(r=>!existing.has(r.account));
  const stripe=rows.filter(r=>/^(15|19)/.test(r.account) && r.account!=='1930' && /\bstripe?\b/i.test(names.get(r.account)||''));
  const suggestion=stripe.length===1 && stripe[0].account!==(company().stripe_account||'1580') &&
    (!existing.has(stripe[0].account) || /\bstripe?\b/i.test(existing.get(stripe[0].account))) ? stripe[0] : null;
  const control=sieControl(text,current?'IB':'UB');
  const count=control.excluded;
  let archive=null;
  if(!current && count && !openingOnly){
    try{archive=parsePastBooks(text,prev,org);}catch{ /* A balance-only export can still be used. */ }
  }
  const detail=table(['Konto i filen','Saldo'],rows.map(r=>[esc(r.account+' · '+r.label),numberCell(r.amount)]));
  const body='<strong>'+esc(company().name)+' · '+iso+' – '+(current?year:prev)+'-12-31</strong>'+
    (current?'<p>Vill du bara hämta startsaldona för '+year+'?</p>':'<p>Vill du använda bokslutet för '+prev+' som start för '+year+'?</p>')+
    '<div class="sie-scope"><strong>'+rows.length+' saldon gäller från 1 januari '+year+' om du godkänner.</strong>'+
    (archive?'<label class="check"><input type="checkbox" name="archive" checked> Spara även '+count+
      (count===1?' händelse':' händelser')+' i ett avslutat år</label><small>Du kan se vad som hände utan att det räknas igen i '+year+'.</small>':
      '<small>'+priorVoucherNote(count,true)+'</small>')+'</div>'+
    (names.size?'<small>'+names.size+' konton från filen blir sökbara i Kontoplan.</small>':'')+
    (missing.length?'<small>'+ (missing.length===1?'Konto '+missing[0].account+' · '+esc(missing[0].label)+' läggs till.':missing.length+' nya konton läggs till från filen.')+'</small>':'')+
    (suggestion?'<label class="row"><input type="checkbox" name="stripe" checked> Använd '+esc(suggestion.account+' · '+suggestion.label)+' för Stripe även framöver</label>':'')+
    '<details><summary>Visa '+rows.length+' saldon</summary>'+detail+'</details>'+
    '<small>AI-ekonomen får bara antal och kategorier för att prioritera uppföljningen.</small>'+
    row(submit('Ja, importera '+rows.length+' saldon'),btn('close','Avbryt'));
  dialog('Startsaldon för '+year,formBox('previousSie',body));
  $('#modal form').siePreview={w:S.w,year,org,rows,suggestion,archive,start:iso,end,control,source:current?'IB':'UB',chart:Object.fromEntries(names)};
  return true;
}
forms.previousSie=async(p,f)=>{
  const d=f.siePreview;
  if(!d || S.w!==d.w || S.year!==d.year || !book() || openingLock())throw Error('Kontrollera företaget och året på nytt.');
  const stripe=p.stripe?d.suggestion?.account:null;
  const opening={year:d.year,org:d.org,start:d.start,end:d.end,source:d.source,lines:d.rows,stripe,chart:d.chart,control:d.control};
  const result=p.archive && d.archive?
    await unwrap(db.rpc('import_past_books',{w:d.w,y:d.year-1,p:d.archive,opening,k:requestId(f)}).abortSignal(S.busy.signal)):
    await finance('sie-opening',opening,requestId(f));
  await finishSieReview(result,d.w,d.year,'settings/years',stripe);
};
