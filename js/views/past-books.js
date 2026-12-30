// Read the journal on the device. Only effective #TRANS rows contribute to totals.
function parsePastBooks(text,year,org){
  const token=/"(?:\\.|[^"\\])*"|\{[^}]*\}|\S+/g;
  const tokens=s=>(s.match(token)||[]).map(t=>t.replace(/^"(.*)"$/,'$1').replace(/\\"/g,'"'));
  const day=s=>{
    if(!/^\d{8}$/.test(s))throw Error('Ett datum saknas i bokföringen.');
    const iso=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);
    if(!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0,10)!==iso)throw Error('Ogiltigt datum i filen.');
    return iso;
  };
  const names=Object.fromEntries(sieSourceAccounts(text)),events=[],ib={},ub={},res={};
  if(!/^\s*#SIETYP\s+"?4"?\s*$/m.test(text) || /^\s*#FLAGGA\s+"?1\b/m.test(text))
    throw Error('Välj en fullständig SIE 4-fil med årets händelser.');
  sieBalances(text,year+1,org,Object.entries(names).map(([code,name])=>({code,name})));
  const control=sieControl(text,'UB');
  let start,end,event;
  for(const raw of text.split(/[\r\n]+/)){
    const line=raw.trim();
    if(line==='}'){event=null;continue;}
    const [tag,a,b,c,d='',e='']=tokens(line);
    if(tag==='#RAR' && a==='0'){start=day(b);end=day(c);}
    if(['#IB','#UB','#RES'].includes(tag) && a==='0'){
      const dest=tag==='#IB'?ib:tag==='#UB'?ub:res;
      if(!(tag==='#RES'?/^[3-8]\d{3}$/:/^[12]\d{3}$/).test(b))throw Error('Kontrollera kontonumren i filen.');
      dest[b]=ore(c);
    }
    if(tag==='#VER'){
      if(!b)throw Error('En händelse saknar nummer.');
      event={ref:[a,b].filter(Boolean).join(' '),day:day(c),title:d,lines:[]};
      events.push(event);
    }
    if(tag==='#TRANS'){
      if(!event || !/^[1-8]\d{3}$/.test(a))throw Error('Kontrollera bokföringsraderna.');
      event.lines.push({account:a,amount:ore(c),text:e,...(d?{day:day(d)}:{}),...(b!=='{}'?{objects:b}:{})});
    }
  }
  if(!events.length || events.length!==control.excluded || end!==year+'-12-31' ||
    events.some(v=>v.day<start || v.day>end))throw Error('Välj hela bokföringen för perioden som slutar '+year+'-12-31.');
  const check={...ib};
  for(const v of events)for(const l of v.lines)check[l.account]=(check[l.account]||0)+l.amount;
  const totals={...ub,...res};
  for(const code of new Set([...Object.keys(totals),...Object.keys(check)]))
    if((totals[code]||0)!==(check[code]||0))throw Error('Beloppen för konto '+code+' går inte ihop.');
  return {org,start,end,names,ib,ub,res,events};
}
function pastBook(year){
  if(book())return data('past_books').find(x=>x.workspace_id===S.w && x.year===year)?.body;
}
async function savePastBooks(w,year,p){
  if(!book() || S.w!==w)throw Error('Välj rätt företag och försök igen.');
  const n=await unwrap(db.rpc('save_past_books',{w,y:year,p}).abortSignal(S.controller.signal));
  if(n!==p.events.length)throw Error('Antalet sparade händelser kunde inte bekräftas.');
}
function attachPastBooks(past){
  if(!book() || !past.start || !past.balances || pastBook(past.year))return '';
  return '<details class="past-upload"><summary>Lägg till årets händelser från SIE-fil</summary>'+
    formBox('pastFile',field('file','SIE 4 för '+past.year,'','file','accept=".se,.si,.sie,.se4" required')+
    '<small>De sparade saldona för '+past.next.year+' ändras inte.</small>','Kontrollera fil')+'</details>';
}
forms.pastFile=async(p,f)=>checkSieFile(async()=>{
  const past=previousStatements().find(x=>String(x.year)===S.param),w=S.w,org=company().org;
  const text=await readSieSource(p.file);
  if(!past || !f.isConnected || S.w!==w || !book())return;
  const body=parsePastBooks(text,past.year,org);
  if(past.start!==body.start || past.balances.some(o=>body.ub[o.account]!==o.amount) ||
    Object.keys(body.ub).filter(k=>body.ub[k]).length!==past.balances.length)
    throw Error('Filen stämmer inte med de sparade saldona för '+past.next.year+'.');
  dialog('Lägg till tidigare bokföring',formBox('savePast',
    '<strong>'+esc(company().name)+' · '+body.start+' – '+body.end+'</strong><p>'+body.events.length+
    ' händelser sparas i ett avslutat år. Du kan läsa och söka i dem. Bokföringen för '+past.next.year+' ändras inte.</p>'+
    row(submit('Spara händelser'),btn('close','Avbryt'))));
  $('#modal form').preview={w,year:past.year,body};
});
forms.savePast=async(_,f)=>{
  const {w,year,body}=f.preview;
  await savePastBooks(w,year,body);
  if(S.w!==w)return;
  $('#modal').close();
  await refresh();
  if(S.w===w)render();
};

// Build the same read-only view from a year closed here, without changing the working year.
function closedStatement(year){
  const own=r=>r.workspace_id===S.w;
  const inYear=r=>own(r) && r.year===year;
  const names=Object.fromEntries(data('accounts').filter(own).map(a=>[a.code,a.name]));
  const events=new Map(data('vouchers').filter(inYear).map(v=>[v.id,{
    day:v.day,ref:v.series+' '+v.number,title:v.title,lines:[]
  }]));
  const final={},res={};
  for(const o of data('openings').filter(inYear))final[o.account]=o.amount;
  for(const line of data('entries')){
    const event=events.get(line.voucher_id);
    if(!own(line) || !event)continue;
    const {account,amount}=line;
    event.lines.push({account,amount});
    const sums=/^[12]/.test(account)?final:res;
    sums[account]=(sums[account]||0)+amount;
  }
  const first=firstFiscalStart();
  const start=first?.startsWith(year+'-')?first:year+'-01-01',end=year+'-12-31';
  const balances=Object.entries(final).filter(([,n])=>n).map(([account,amount])=>({account,amount}));
  return {year,next:{year:year+1},balances,body:{start,end,names,events:[...events.values()],res}};
}
function pastTotals(res){
  // Account 8999 transfers the year's result. Counting it as a cost would hide the profit.
  let income=0,cost=0;
  for(const [code,value] of Object.entries(res)){
    if(code==='8999')continue;
    if(/^3/.test(code)||(/^8/.test(code)&&value<0))income-=value;
    else if(/^[4-8]/.test(code))cost+=value;
  }
  return [income,cost,income-cost];
}
function pastName(body,code){
  const name=body.names[code]||'Konto '+code;
  const labels={
    'Kundfordringar':'Pengar som kunderna är skyldiga företaget',
    'Företagskonto/checkkonto/affärskonto':'Företagets bankkonto',
    'Skulder till närstående personer':'Skuld till ägare eller närstående',
    'Skatteskulder':'Skatt kvar att betala',
    'Redovisningskonto för moms':'Moms att betala eller få tillbaka',
    'Övriga upplupna kostnader och förutbetalda intäkter':'Kostnader eller förskott över årsskiftet',
    'Leverantörsskulder':'Obetalda fakturor från leverantörer',
    'Skatt som belastar årets resultat':'Skatt på årets resultat'
  };
  return Object.hasOwn(labels,name)?labels[name]:name;
}
function eventTitle(v){return v.title||v.lines.find(l=>l.text)?.text||'Händelse '+v.ref;}
function pastEvent(v,body){
  const moneyIn=total(v.lines,l=>/^19/.test(l.account)?l.amount:0);
  const movement=moneyIn?(moneyIn>0?'In på konto':'Ut från konto'):'';
  const lines=v.lines.map(l=>'<div class="old-line"><span>'+esc(pastName(body,l.account))+
    '<small>'+esc([l.account,l.day,l.text,l.objects].filter(Boolean).join(' · '))+'</small></span><b>'+
    money(Math.abs(l.amount))+'<small>'+(l.amount<0?'Kredit':'Debet')+'</small></b></div>').join('');
  return '<details class="old-event"><summary><span>'+esc(eventTitle(v))+'<small>'+esc(v.day)+' · '+esc(v.ref)+
    '</small></span>'+(movement?'<b>'+money(Math.abs(moneyIn))+'<small>'+movement+'</small></b>':'')+icon('ChevronDown')+
    '</summary><div class="old-lines"><strong>Så bokfördes det</strong>'+lines+'</div></details>';
}
function pastJournal(body){
  const items=body.events.slice().sort((a,b)=>b.day.localeCompare(a.day)||a.ref.localeCompare(b.ref,'sv',{numeric:true}));
  return '<div class="old-journal"><label>Sök bland händelser<input type="search" data-input="oldSearch" placeholder="Namn, datum, nummer eller konto"></label>'+
    '<small role="status">'+items.length+' av '+items.length+' händelser</small>'+items.map(v=>pastEvent(v,body)).join('')+'</div>';
}
inputs.oldSearch=el=>{
  const box=el.closest('.old-journal'),items=$$('.old-event',box);
  const search=el.value.toLocaleLowerCase('sv').trim().split(/\s+/);
  let count=0;
  for(const item of items){
    const text=item.textContent.toLocaleLowerCase('sv');
    item.hidden=!search.every(word=>text.includes(word));
    if(!item.hidden)count++;
  }
  $('[role=status]',box).textContent=count?count+' av '+items.length+' händelser':'Ingen träff. Prova ett annat sökord.';
};
function pastResults(past){
  const {body}=past;
  const totals=pastTotals(body.res);
  const compare=S.year>past.year && !S.month && data('vouchers').some(v=>v.year===S.year && v.workspace_id===S.w);
  const now=compare?pastTotals(Object.fromEntries(S.report.map(r=>[r.account,r.movement]))):[];
  const names=['Intäkter','Kostnader inklusive skatt','Resultat efter skatt'];
  const row=(name,value)=>'<div class="old-line"><span>'+esc(name)+'</span><b>'+money(value||0)+'</b></div>';
  const entries=Object.entries(body.res).filter(([code])=>code!=='8999');
  const group=(income,title)=>'<h3>'+title+'</h3>'+entries.filter(([c,n])=>(/^3/.test(c)||(/^8/.test(c)&&n<0))===income)
    .map(([c,n])=>row(pastName(body,c)+' · '+c,income?-n:n)).join('')+row('Summa',totals[income?0:1]);
  return '<div class="past-balances"><section>'+group(true,names[0])+'</section><section>'+group(false,names[1])+'</section></div>'+
    row(names[2],totals[2])+(compare?'<details><summary>Jämför med '+S.year+'</summary><p>Jämförelsen gäller hela tidigare perioden och det som hittills bokförts för '+S.year+'.</p>'+
    '<div class="past-balances">'+[totals,now].map((s,i)=>'<section><h3>'+(i?S.year:esc(body.start+' – '+body.end))+'</h3>'+s.map((n,j)=>row(names[j],n)).join('')+'</section>').join('')+'</div></details>':
    '<small>'+(S.month?'Välj Hela året på översikten för att jämföra.':'Du kan jämföra med '+S.year+' när du har bokfört årets första händelse.')+'</small>');
}
function pastPage(past,back,balances){
  const {body,year,next}=past;
  const [income,cost,result]=pastTotals(body.res);
  const stat=(label,value)=>'<div><small>'+label+'</small><strong>'+money(value||0)+'</strong></div>';
  const intro='<div class="old-intro"><strong>'+esc(body.start+' – '+body.end)+'</strong>'+badge('Avslutat år')+'</div>'+
    '<p>Här ser du hur företaget gick och vad som bokfördes. Bara saldona vid årets slut följer med till '+next.year+'.</p>'+
    '<div class="old-stats">'+stat('Intäkter',income)+stat('Kostnader inkl. skatt',cost)+stat(result<0?'Förlust':'Vinst',Math.abs(result))+'</div>';
  const tabs=['Händelser ('+body.events.length+')','Intäkter och kostnader','Tillgångar och skulder'];
  return back+'<section class="panel past-book">'+intro+
    '<div class="old-tabs" role="group" aria-label="Visa tidigare bokföring">'+
    tabs.map((s,i)=>'<button type="button" data-do="pastTab" data-id="'+i+'" aria-pressed="'+(i===0)+'">'+s+'</button>').join('')+'</div>'+
    '<div class="old-pane">'+pastJournal(body)+'</div><div class="old-pane" hidden>'+pastResults(past)+'</div>'+
    '<div class="old-pane" hidden><p>Belopp den 31 december '+year+'. De används som start den 1 januari '+next.year+'.</p>'+balances+'</div></section>';
}
actions.pastTab=(id,el)=>{
  const box=el.closest('.past-book');
  for(const b of $$('[data-do=pastTab]',box))b.setAttribute('aria-pressed',String(b===el));
  $$('.old-pane',box).forEach((pane,i)=>pane.hidden=i!==Number(id));
};
// Compare only the AI-extracted vendor with this company's prior expense descriptions, on device.
function pastExpenseExample(party){
  const body=pastBook(S.year-1);
  if(!body || !party)return '';
  const norm=s=>String(s).toLocaleLowerCase('sv').replace(/[^\p{L}\d]+/gu,' ').replace(/\b(invoice|faktura|ab|ltd|inc)\b/g,'').trim();
  const key=norm(party);
  if(key.length<4)return '';
  const matches=body.events.filter(v=>norm(eventTitle(v))===key && v.lines.some(l=>/^[4-7]/.test(l.account)&&l.amount>0));
  const recent=matches.sort((a,b)=>b.day.localeCompare(a.day))[0];
  if(!recent)return '';
  return '<details class="run-done"><summary>Liknande inköp från '+esc(eventTitle(recent))+' · '+esc(recent.day)+'</summary>'+
    '<p>Så bokfördes kostnaden då. Inget har fyllts i från det gamla inköpet.</p>'+
    recent.lines.filter(l=>/^[4-7]/.test(l.account)).map(l=>'<p>'+esc(pastName(body,l.account))+' · '+esc(l.account)+' · '+money(l.amount)+'</p>').join('')+
    link('yearEnd/'+(S.year-1),'Visa tidigare händelser','ArrowRight')+'</details>';
}

function pastLookup(year){
  return '<details class="old-lookup"><summary>Hur bokfördes det förra året?</summary>'+
    '<p>Sök i tidigare bokföring på den här enheten. Uppgifterna skickas inte till AI-tjänsten.</p>'+
    '<div data-old-lookup="'+year+'"></div></details>';
}

document.addEventListener('toggle',e=>{
  if(!e.target.matches?.('details.old-lookup[open]'))return;
  const slot=e.target.querySelector('[data-old-lookup]');
  const body=slot && pastBook(Number(slot.dataset.oldLookup));
  if(body && !slot.hasChildNodes())slot.innerHTML=pastJournal(body);
},true);
