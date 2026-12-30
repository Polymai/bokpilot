// The panel and full-page chat share one transient session. Stored turns live in the user's analyses.
function chatState(){
  const owner=[S.w,S.session.user.id,member().role].join('/');
  if(S.chat?.owner!==owner)S.chat={owner,thread:crypto.randomUUID(),draft:'',open:false};
  return S.chat;
}
function chatThreads(){
  const threads=new Map();
  for(const a of data('analyses').filter(a=>a.workspace_id===S.w && a.actor===S.session.user.id && a.result?.chat?.thread)
    .sort((a,b)=>a.created_at.localeCompare(b.created_at))){
    const id=a.result.chat.thread;
    if(!threads.has(id))threads.set(id,[]);
    threads.get(id).push(a);
  }
  return [...threads.values()].sort((a,b)=>b.at(-1).created_at.localeCompare(a.at(-1).created_at));
}
function chatScope(){
  if(S.page==='assistant' && !S.param && S.chat?.origin)return S.chat.origin;
  const types={invoices:'invoices',review:'documents',accounting:'vouchers',bank:'bank_rows'};
  const record=types[S.page] && findRow(types[S.page],S.param);
  const name=({invoices:'Faktura',review:'Underlag',accounting:'Bokförd händelse',bank:'Bankrad'})[S.page];
  const screen=S.page==='reports'?currentNavPath():S.page;
  const label=record?name+' '+(record.number||record.day||''):S.page==='assistant'?'':$('main h1')?.textContent;
  return {screen,record:record?.id,label};
}
function pilotFace(){
  return '<svg class="pilot-face" aria-hidden="true" viewBox="0 0 48 48" fill="none">'+
    '<path d="M24 13V8" stroke="#88e3cb" stroke-width="2.6"/><circle cx="24" cy="6" r="3" fill="#88e3cb"/>'+
    '<rect x="3" y="21" width="42" height="11" rx="4" fill="#79d9be"/>'+
    '<path d="M8 21Q8 12 18 12H30Q40 12 40 21V31Q40 40 30 40H22L15 44V39Q8 38 8 30Z" fill="#f3fffb"/>'+
    '<rect x="12" y="17" width="24" height="16" rx="7" fill="#102f3e"/>'+
    '<g class="pilot-eyes" fill="#8de5cb"><rect x="17" y="22" width="3.5" height="6" rx="1.75"/><rect x="27.5" y="22" width="3.5" height="6" rx="1.75"/></g></svg>';
}
function chatBtn(action,label,glyph='',id='',only=false){
  return '<button type="button" data-chat="'+action+'" data-id="'+esc(id)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+
    (glyph?icon(glyph):'')+(only?'':esc(label))+'</button>';
}
function chatMount(full=false){
  if(!write() || (!full && S.page==='assistant' && (!S.param || (!book() && S.param!=='answers'))))return '';
  return '<div class="pilot-host '+(full?'pilot-full':'pilot-float')+'"></div>';
}
function chatHistoryList(threads,all){
  return '<div class="pilot-history"><div><strong>Tidigare chattar</strong>'+
    (!all && threads.length>3?chatBtn('history','Visa alla'):'')+'</div>'+
    (all?threads:threads.slice(0,3)).map(rows=>{
      const first=rows[0].result.chat;
      return '<button type="button" data-chat="thread" data-id="'+esc(first.thread)+'">'+icon('Clock3')+'<span>'+
        esc(first.question)+'</span><small>'+esc(rows.at(-1).created_at.slice(0,10))+'</small></button>';
    }).join('')+(!threads.length?'<p>Dina chattar för det här företaget visas här.</p>':'')+'</div>';
}
function chatIntro(threads,scope){
  const example=scope.screen==='invoices' && scope.record?'Vad återstår att betala på fakturan?':
    scope.screen==='bank'?'Matcha det som går':scope.screen.startsWith('reports/')?'Förklara den här rapporten':'Hur går företaget?';
  return '<div class="pilot-welcome"><strong>Hej! Vad kan jag hjälpa dig med?</strong><p>Fråga med egna ord eller visa mig ett kvitto, så tar vi det steg för steg.</p><div>'+
    chatBtn('attach','Lägg till kvitto','ReceiptText')+chatBtn('ask',example,'ChartNoAxesCombined',example)+
    chatBtn('ask','Vad saknas?','ListChecks','Vad saknas i bokföringen för den valda perioden?')+'</div>'+
    '<small>Frågor och relevanta uppgifter skickas till OpenAI. Chatten sparas för dig i det här företaget.</small></div>'+
    (threads.length?chatHistoryList(threads,false):'');
}
const chatSteps={
  upload:['Sparar underlaget','Underlaget sparat'],
  document:['Öppnar underlaget','Underlaget hämtat'],
  accounts:['Hämtar företagets konton','Konton hämtade'],
  extract:['Läser datum, belopp och moms','Underlaget läst'],
  verify:['Kontrollerar belopp och kontoförslag','Belopp och kontoförslag granskade'],
  bank:['Jämför med företagets bankrader','Bankrader jämförda'],
  bankUnavailable:['Kunde inte läsa bankraderna','Kunde inte läsa bankraderna'],
  stripeStatus:['Kontrollerar Stripe i Bokpilot','Stripe-inställningar kontrollerade'],
  stripeSync:['Hämtar transaktioner och fakturor från Stripe','Hämtningen från Stripe klar'],
  stripeCounts:['Räknar importerade Stripe-uppgifter','Stripe-uppgifter genomgångna'],
  report:['Hämtar periodens siffror','Periodens siffror hämtade'],
  checks:['Går igenom det som återstår','Öppna uppgifter granskade'],
  context:['Läser din fråga i sitt sammanhang','Frågan genomgången'],
  answer:['Formulerar ett svar','Svaret klart'],
  save:['Sparar i chatten','Sparat i chatten'],
  sync:['Uppdaterar chatten','Chatten uppdaterad']
};
function chatActivity(c){
  const past=c.steps.slice(0,-1).slice(-3).map(k=>'<div>'+(k==='bankUnavailable'?'!':icon('Check'))+esc(chatSteps[k][1])+'</div>').join('');
  return past+'<div class="pilot-thinking">'+pilotFace()+esc(c.pending)+'<i></i></div>';
}
function chatExplanation(row){
  const r=row.result,v=r.review,parts=[];
  const add=(name,value)=>{if(value)parts.push('<div><b>'+esc(name)+'</b>'+esc(value)+'</div>');};
  if(row.document_id){
    add('Mitt förslag',r.reason);
    add('Från underlaget',r.evidence);
    if(v?.category==='receipts')add('Företagets bankkonto','Jag har inte letat efter köpet på företagets konto eftersom du markerade det som ett privat utlägg.');
    if(v?.category==='out')add('Vem betalade?','Du valde att företaget betalade.');
    if(v && r.kind!=='settlement'){
      const tax=Number.isFinite(r.tax)?r.tax.toLocaleString('sv-SE',{minimumFractionDigits:2})+' '+(r.currency||''):'';
      add('Moms',v.vatCheck===true?'Med en momssats på '+r.vat+' % blir momsen '+tax+'. Det stämmer med beloppet jag läste på underlaget.':
        v.vatCheck===false?'Jag får inte ihop momsbeloppet med totalsumman och momssatsen. Kontrollera underlaget.':
        'Det saknas uppgifter för att jämföra momsen med totalsumman.');
    }
    if(v && Object.hasOwn(v,'bankCount')){
      const n=v.bankCount;
      add('Företagets bankkonto',n==null?'Jag kunde inte läsa bankraderna.':
        (n===0?'Jag hittade ingen omatchad utbetalning':n===1?'Jag hittade en omatchad utbetalning':
          'Jag hittade '+n+' omatchade utbetalningar')+' med samma datum och belopp bland de importerade bankraderna. Ingen matchning har gjorts.');
    }
  }else if(v){
    add('Underlag för svaret',r.basis);
    if(r.stripe?.counts){
      const n=r.stripe.counts;
      add('Stripe i Bokpilot','Transaktioner '+n.transactions+' · Fakturor '+n.invoices+' · Betalda fakturor '+n.paidInvoices+' · Utbetalningar '+n.payouts);
    }
    const record=({invoices:'den öppna fakturan',review:'det öppna underlaget',bank:'den valda bankraden',accounting:'den valda bokföringsposten'})[v.record];
    const sources=[v.report?'bokförda belopp för perioden':'',v.checks?'öppna uppgifter':'',record,v.history?'tidigare meddelanden i chatten':''].filter(Boolean);
    if(sources.length && (r.basis || record || r.intent!=='other'))
      add('Jag gick igenom',new Intl.ListFormat('sv-SE').format(sources)+'.');
  }
  return parts.length?'<details class="pilot-why"><summary>Så kom jag fram till det</summary>'+parts.join('')+'</details>':'';
}
function chatMessage(row){
  const r=row.result,m=r.chat,doc=row.document_id && findRow('documents',row.document_id);
  const own='<div class="pilot-me">'+esc(m.question)+'</div>';
  if(r.intent==='greeting' && !row.document_id)
    return own+'<div class="pilot-answer"><div>'+esc(r.answer)+'</div></div>';
  let answer=esc(r.answer),next='';
  if(row.document_id){
    const saved={receipts:'Kvittot är sparat som ett privat utlägg.',out:'Kvittot är sparat under företagets inköp.',
      supplier:'Fakturan är sparad bland företagets inköp.',sales:'Underlaget är sparat under försäljning.'};
    answer=doc?'Tack! '+esc(saved[doc.category]||'Underlaget är sparat i arkivet.'):'Underlaget är inte längre tillgängligt.';
    if(doc){
      const amount=Number.isFinite(r.total)?r.total.toLocaleString('sv-SE',{minimumFractionDigits:2})+' '+(r.currency||''):'';
      answer+='<strong>'+esc([r.party,amount,r.day].filter(Boolean).join(' · '))+'</strong>'+
        (doc.status==='pending'?'Det är inte bokfört än. Öppna underlaget om du vill se mitt förslag.':'')+
        (r.account?'<details><summary>Kontoförslag</summary>'+esc(r.account)+'</details>':'');
      next=link('review/'+doc.id,'Visa underlag','ArrowRight');
    }
  }else if(r.intent==='invoice')next=btn('aiDraft','Granska fakturautkast',row.id);
  else if(r.intent==='stripe'){
    const connected=admin() && data('connections')[0];
    const canSync=connected && !r.stripe?.synced && r.start_day && r.end_day &&
      !['restricted','unknown','none'].includes(r.stripe?.mode);
    if(canSync)next=chatBtn('stripeSync',connected.key_mode==='test'?'Hämta testdata från Stripe':'Hämta från Stripe','RefreshCw',row.id);
    if(showStripe() || admin())next+=link('stripe',admin() && !connected?'Anslut Stripe':'Öppna Stripe','ArrowRight');
  }
  else if(r.intent==='vat')next=btn('answerVat','Visa momsrapport',row.id);
  else if(r.intent==='receipt')next=chatBtn('attach','Bifoga kvitto','Upload');
  else if(r.intent==='controls' && book())next=btn('answerChecks','Visa checklistan',row.id);
  else if(r.intent==='match' && book())next=period().join('/')===r.start_day+'/'+r.end_day?
    chatBtn('match','Se vilka betalningar som passar ihop','ArrowRight'):link('bank','Öppna bank','ArrowRight');
  else if(r.intent==='period' && book())next=btn('answerRun','Se vad som kan bokföras',row.id);
  const date=r.start_day && r.end_day?r.start_day+' – '+r.end_day:m.period.join(' – ');
  return own+'<div class="pilot-answer"><small>AI-ekonomen · '+esc(date)+'</small><div>'+answer+'</div>'+
    chatExplanation(row)+(r.warning?'<details><summary>Det här behöver vi kolla</summary>'+esc(r.warning)+'</details>':'')+next+'</div>';
}
function chatComposer(c){
  const file=c.file, sheet=file && /\.(csv|xlsx?|xls)$/i.test(file.name);
  const kinds=sheet?[['bank','Kontoutdrag'],...(/\.xlsx$/i.test(file.name)&&book()?[['partner','Benifex eller Epassi']]:[])]:
    [['out','Kvitto · företaget betalade'],['receipts','Kvitto · jag betalade själv'],['supplier','Leverantörsfaktura'],['sales','Försäljningsunderlag'],
      ...(file && /\.pdf$/i.test(file.name)?[['bank','Kontoutdrag']]:[])];
  const transfer=['bank','partner'].includes(c.kind);
  return '<form class="pilot-composer" data-chat-form>'+
    (file?'<div class="pilot-file"><span>'+esc(file.name)+'</span>'+chatBtn('remove','Ta bort fil','X','',true)+
    '<select required aria-label="Typ av underlag" data-pilot-kind>'+options([['','Vad har du lagt till?'],...kinds],c.kind)+'</select><small>'+
    (transfer?'Fortsätt till importen för att granska filen.':'Filen sparas i företaget och analyseras med OpenAI. Inget bokförs nu.')+'</small></div>':'')+
    '<input type="file" hidden data-pilot-file accept=".jpg,.jpeg,.png,.pdf,.csv,.xlsx,.xls">'+
    (transfer?'<button class="primary" type="submit">Fortsätt till importen</button>':
    '<div class="pilot-input">'+chatBtn('attach','Bifoga fil','Plus','',true)+
    '<textarea rows="1" maxlength="2500" aria-label="Meddelande till AI-ekonomen" placeholder="Skriv ett meddelande…" '+(file?'':'required')+'>'+esc(c.draft)+'</textarea>'+
    '<button type="submit" class="primary" aria-label="Skicka meddelande">'+icon('ArrowRight')+'</button></div>')+'</form>';
}
function paintChat(focus=false){
  const host=$('.pilot-host');
  if(!host || !write())return;
  const c=chatState(),full=host.classList.contains('pilot-full');
  if(full)c.open=false;else c.origin=null;
  const floating=!full && c.open;
  const overlay=floating && matchMedia('(max-width:700px)').matches;
  for(const el of $$('.workspace,#drawer'))el.inert=overlay;
  if(!full && !c.open){
    host.innerHTML='<button class="pilot-launch'+(c.pending?' working':'')+'" type="button" data-chat="open" aria-label="Öppna AI-ekonomen" title="Öppna AI-ekonomen">'+pilotFace()+'</button>';
    return;
  }
  const scope=chatScope(),threads=chatThreads(),turns=threads.find(t=>t[0].result.chat.thread===c.thread)||[];
  const sub=[company().name,S.month?S.year+'-'+S.month:S.year,scope.record?scope.label:''].filter(Boolean).join(' · ');
  const bar='<div class="pilot-bar"><span class="pilot-avatar">'+pilotFace()+'</span><div><strong>Din AI-ekonom</strong><small>'+esc(sub)+'</small></div>'+
    chatBtn('new','Ny chatt','Plus','',true)+chatBtn('history','Tidigare chattar','Clock3','',true)+
    (!full?chatBtn('expand','Öppna stor vy','ArrowUpRight','',true)+chatBtn('close','Stäng chatten','X','',true):'')+'</div>';
  const content=c.history?chatHistoryList(threads,true):
    (turns.length?turns.map(chatMessage).join(''):c.pending?'':chatIntro(threads,scope));
  const pending=c.pending?'<div class="pilot-me">'+esc(c.draft||c.file?.name)+'</div><div class="pilot-activity" role="status">'+
    chatActivity(c)+'</div>':'';
  host.innerHTML='<section class="pilot-chat" aria-label="Chatt med AI-ekonomen"'+(floating?' role="dialog" aria-modal="'+overlay+'"':'')+'>'+bar+
    '<div class="pilot-log" role="log" aria-live="polite">'+content+pending+
    (c.error?'<div role="alert">'+esc(c.error)+(c.saved?link('review/'+c.saved,'Visa sparat underlag','ArrowRight'):'')+'</div>':'')+'</div>'+
    (c.history?chatBtn('history','Till chatten','ArrowLeft'):c.pending?'':chatComposer(c))+'</section>';
  const log=$('.pilot-log',host);
  if(!c.history && (turns.length || c.pending || c.error))log.scrollTop=log.scrollHeight;
  if(focus)($('textarea',host)||$('button',host))?.focus({preventScroll:true});
}

function chatFile(file){
  const c=chatState();
  if(!file || c.pending)return;
  c.error='';c.saved=null;c.key=null;
  c.file=file;
  c.kind=/\.(csv|xlsx?)$/i.test(file.name)?'bank':/privat|eget kort|mitt kort/i.test(c.draft)?'receipts':'';
  paintChat();
}
function chatImport(c){
  const bank=c.kind==='bank',file=c.file;
  if(!bank && !book())throw Error('Du behöver bokföringsbehörighet.');
  const pick=()=>{
    if(S.chat!==c)return;
    const input=$(bank?'[data-form=bankFile] [name=file]':'[data-form=upload] [name=files]');
    if(!input){notify('Välj filen i importen.',true);return;}
    const files=new DataTransfer();files.items.add(file);input.files=files.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
    input.closest('form').scrollIntoView({block:'center'});
  };
  c.file=null;c.kind=null;c.open=false;
  history.pushState(null,'',bank?'#bank':'#in');render();pick();
}
async function sendChat(selectedPeriod){
  const c=chatState();
  if(c.pending || S.busy || !write() || (c.file && !c.kind) || (!c.draft.trim() && !c.file))return;
  c.error='';c.saved=null;
  const {screen,record}=chatScope(),file=c.file;
  const payload={thread:c.thread,question:c.draft.trim()||'Granska '+categories[c.kind]?.toLowerCase(),period:selectedPeriod||period(),screen,record};
  if(!file && admin() && data('connections')[0])payload.stripeConnection=data('connections')[0].id;
  const key=c.key ||= crypto.randomUUID();
  const current=()=>S.chat===c && write() && c.owner===[S.w,S.session?.user.id,member()?.role].join('/');
  try{
    if(file && ['bank','partner'].includes(c.kind))return chatImport(c);
    c.steps=file?['upload']:[];
    c.pending=file?'Sparar underlaget…':'Jag tittar på det…';paintChat();
    const progress=k=>{
      if(!current() || !Object.hasOwn(chatSteps,k) || c.steps.at(-1)===k)return;
      if(k==='bankUnavailable' && c.steps.at(-1)==='bank')c.steps.pop();
      c.steps.push(k);
      c.pending=chatSteps[k][0]+'…';
      const target=$('.pilot-activity');
      if(!target)return;
      const log=target.closest('.pilot-log'),follow=log.scrollHeight-log.scrollTop-log.clientHeight<45;
      target.innerHTML=chatActivity(c);
      if(follow)log.scrollTop=log.scrollHeight;
    };
    if(file){
      const doc=await upload(file,c.kind);
      if(!current())return;
      c.saved=doc.id;
      if(doc.status && (doc.category!==c.kind || doc.status!=='pending' || suggestion(doc.id))){
        c.file=null;
        throw Error('Det här underlaget finns redan. Ingen kopia har skapats.');
      }
      progress('document');
      const answer=await edge('analyse',{...payload,id:doc.id},'doc:'+doc.id,progress);
      if(answer.chat?.thread!==c.thread)throw Error('Underlaget har redan analyserats. Öppna det sparade underlaget.');
    }else {
      const result=await edge('assistant',payload,key,progress);
      if(!current())return;
      if(result.stripe?.synced)c.synced=true;
    }
    if(!current())return;
    if(c.steps.length)progress('sync');
    if(file || c.synced)await refresh();
    else {
      const rows=await allRows('analyses');
      if(current())S.data.analyses=rows;
    }
    if(!current())return;
    c.file=null;c.kind=null;c.draft='';c.key=null;c.saved=null;
  }catch(e){
    if(!current())return;
    c.error=explain(e);
    if(c.saved)await refresh().catch(()=>{});
  }finally{
    if(current()){c.pending='';c.steps=[];c.synced=false;paintChat(true);}
  }
}
function hideChat(){
  const c=S.chat;
  if(c?.open){c.open=false;paintChat();$('.pilot-launch')?.focus({preventScroll:true});}
}
document.addEventListener('click',e=>{
  const host=e.target.closest('.pilot-host');
  if(!host || !write())return;
  const el=e.target.closest('[data-chat]'),c=chatState();
  if(!el){
    if(c.open && e.target.closest('a,[data-do]'))setTimeout(()=>{if(c===S.chat)hideChat();},0);
    return;
  }
  const action=el.dataset.chat;
  if(action==='close')return hideChat();
  if(action==='expand'){c.origin=chatScope();c.open=false;go('assistant');return;}
  if(action==='open'){closeMenu();c.open=true;return paintChat(true);}
  if(c.pending)return;
  if(action==='attach')return $('[data-pilot-file]',host)?.click();
  if(action==='history')c.history=!c.history;
  if(action==='new' || action==='thread'){
    c.origin=null;
    c.thread=el.dataset.id||crypto.randomUUID();c.history=false;c.draft='';c.file=null;c.kind=null;
  }
  if(action==='remove'){c.file=null;c.kind=null;}
  if(action==='ask'){
    if(c.file || c.draft.trim())return $('textarea',host)?.focus();
    c.draft=el.dataset.id;c.key=null;return sendChat();}
  if(action==='stripeSync' && admin()){
    const item=findRow('analyses',el.dataset.id),r=item?.result;
    if(!r || item.actor!==S.session.user.id || item.workspace_id!==S.w || r.chat?.thread!==c.thread || r.intent!=='stripe')return;
    if(c.file || c.draft.trim()){
      c.error='Skicka eller ta bort ditt påbörjade meddelande först.';return paintChat(true);
    }
    c.draft='Hämta från Stripe';c.key=null;
    return sendChat([r.start_day,r.end_day]);
  }
  if(action==='match' && book()){hideChat();return actions.batch();}
  c.error='';c.saved=null;c.key=null;paintChat(!c.history);
});
document.addEventListener('submit',e=>{
  if(!e.target.matches('[data-chat-form]'))return;
  e.preventDefault();e.stopImmediatePropagation();sendChat();
});
document.addEventListener('input',e=>{
  if(!e.target.matches('.pilot-composer textarea'))return;
  const c=chatState();c.draft=e.target.value;c.key=null;
  e.target.style.height='auto';e.target.style.height=Math.min(108,e.target.scrollHeight)+'px';
});
document.addEventListener('change',e=>{
  if(e.target.matches('[data-pilot-file]'))chatFile(e.target.files[0]);
  if(e.target.matches('[data-pilot-kind]')){const c=chatState();c.kind=e.target.value;c.key=null;paintChat();}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && S.chat?.open && !$('#modal').open)hideChat();
  if(e.target.matches('.pilot-composer textarea') && e.key==='Enter' && !e.shiftKey && !e.isComposing){
    e.preventDefault();e.target.form.requestSubmit();
  }
});
document.addEventListener('paste',e=>{
  if(e.target.closest('.pilot-composer') && e.clipboardData?.files.length){e.preventDefault();chatFile(e.clipboardData.files[0]);}
});
matchMedia('(max-width:700px)').addEventListener('change',()=>{if(S.chat?.open)paintChat();});
