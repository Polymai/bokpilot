// Read originals in the browser. Only the aggregate report leaves this module for storage.
import {unzipSync} from '../../assets/fflate.mjs';
import * as xl from '../../assets/xlsx.mjs';
import {getDocument, GlobalWorkerOptions} from '../../assets/pdf.min.mjs';
GlobalWorkerOptions.workerSrc = new URL('../../assets/pdf.worker.min.mjs', import.meta.url).href;

const requireValue = (ok, message='Kontrollera format och belopp') => { if (!ok) throw Error(message); };
const cents = v => {
  const x = String(v??'').replace(/\s/g,'').replace(',','.');
  requireValue(/^-?\d+(\.\d+)?$/.test(x) && Math.abs(+x)<1e10 && Math.abs(+x*100-Math.round(+x*100))<0.001);
  return Math.round(+x*100);
};
const usdFormat = x => cents(x.replaceAll(',',''));
const sum = (rows,k) => rows.reduce((a,r)=>a+r[k],0);
const shift = (day,n) => new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
function date(v) {
  if(typeof v==='number') {
    const d=xl.SSF.parse_date_code(v);
    v=[d.y,String(d.m).padStart(2,'0'),String(d.d).padStart(2,'0')].join('-');
  }
  const s=String(v).slice(0,10).replace(/^(\d\d)\.(\d\d)\.(\d{4})$/,'$3-$2-$1');
  requireValue(/^\d{4}-\d\d-\d\d$/.test(s) && shift(s,0)===s);
  return s;
}
async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
function unpack(bytes,inner=false) {
  const names=new Set();
  let total=0;
  const entries=unzipSync(bytes,{filter:f=>{
    const key=f.name.replaceAll('\\','/').normalize('NFC');
    requireValue(!names.has(key) && !/(^|\/)\.\.(\/|$)|^\/|:|\0/.test(key) && key.length<=500,'Ogiltigt eller upprepat filnamn i ZIP.');
    names.add(key);
    requireValue(names.size<=1200 && f.originalSize<=16e6 && (total+=f.originalSize)<=(inner?25e6:100e6),'För stort arkiv. Dela upp underlaget.');
    return !key.endsWith('/');
  }});
  requireValue(Object.keys(entries).length>0,'Arkivet är tomt.');
  return entries;
}
function sheet(bytes) {
  unpack(bytes,true);
  const wb=xl.read(bytes,{type:'array',cellHTML:false,sheetRows:5002});
  const sh=wb.Sheets[wb.SheetNames[0]];
  requireValue(wb.SheetNames.length===1 && sh?.['!ref'] && !sh['!fullref'] && !wb.Workbook?.WBProps?.date1904 &&
    xl.utils.decode_range(sh['!ref']).e.c<100,'Kontrollera blad, formler och storlek.');
  // Only ignore Benifex's trailing SUM line. Do not evaluate workbook formulas.
  const tail=Object.keys(sh).reduce((n,k)=>Math.max(n,Number(k.match(/^[A-Z]+(\d+)$/)?.[1]||0)),0);
  const footer=sh.B1?.v==='Självfakturaomgång' && sh['X'+tail]?.f===(tail===3?'SUM(X2)':'SUM(X2:X'+(tail-1)+')') &&
    sh['Y'+tail]?.f===(tail===3?'SUM(Y2)':'SUM(Y2:Y'+(tail-1)+')') && !sh['V'+tail]?.v && !sh['B'+tail]?.v;
  requireValue(!Object.entries(sh).some(([k,c])=>c?.f && !(footer && ['X'+tail,'Y'+tail].includes(k))),'Kontrollera formler i specifikationen.');
  const [header,...values]=xl.utils.sheet_to_json(sh,{header:1,blankrows:false,raw:true,defval:''});
  if(footer) values.pop();
  const labels=header.map(x=>String(x).trim().toLowerCase());
  const rows=values.filter(r=>r.some(v=>v!=='')).map(r=>Object.fromEntries(labels.map((label,j)=>[label,r[j]])));
  requireValue(rows.length && !labels.some((x,i)=>x && labels.indexOf(x)!==i));
  return {labels,rows};
}
async function pdfText(bytes,max=1) {
  const task=getDocument({data:bytes.slice(),disableFontFace:true,useSystemFonts:false,verbosity:0});
  try {
    const doc=await task.promise, text=[];
    requireValue(max===1 || doc.numPages<=max,'För många sidor.');
    for(let i=1;i<=Math.min(max,doc.numPages);i++){
      const p=await doc.getPage(i);
      text.push((await p.getTextContent()).items.map(x=>x.str).join(' ').replace(/[\s\u200b]+/g,' '));
    }
    return text.join(' ');
  } finally { await task.destroy(); }
}
function bank(text,org) {
  const owner=text.match(/Kontohavare .*?(\d{10})\d*\s+Konto/i);
  requireValue(owner && owner[1]===org,'Kontrollera bolaget på kontoutdraget.');
  const [,start,end]=text.match(/Valuta SEK (\d{4}-\d\d-\d\d) - (\d{4}-\d\d-\d\d)/)||[];
  requireValue(start && shift(end,1).endsWith('-01') && start.slice(0,7)===end.slice(0,7));
  const balance=key=>cents(text.match(new RegExp(key+String.raw` saldo \([^)]+\) (-?[\d ]+,\d\d)`,'i'))?.[1]);
  const opening=balance('Ingående'),closing=balance('Utgående');
  const body=text.match(/Bokfört saldo (.*?)Utgående saldo/i)?.[1]?.trim();
  requireValue(body!==undefined);
  let current=opening;
  const items=[];
  for(const s of body?body.split(/ (?=\d{4}-\d\d-\d\d \d{4}-\d\d-\d\d )/):[]){
    const [,day,ref,v,b]=s.match(/^(\d{4}-\d\d-\d\d) \d{4}-\d\d-\d\d (.+?) (-?\d{1,3}(?: \d{3})*,\d\d) (-?\d{1,3}(?: \d{3})*,\d\d)$/)||[];
    const amount=cents(v);
    requireValue(date(day)>=start && day<=end && (current+=amount)===cents(b));
    items.push({day,amount,kind:/benif/i.test(ref)?'direct':/^BG\b/i.test(ref)?'bg':'other'});
  }
  requireValue(current===closing);
  return {start,end,opening,closing,items};
}
function stripe(text) {
  const [,mon,y,first]=text.match(/Starting balance ([A-Za-z]+) 1, (\d{4}) UTC ([\d,.]+)kr/)||[];
  const month='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(mon)+1;
  requireValue(month && text.includes('Balance summary'));
  const [,gross,fees]=text.match(/before fees ([\d,.]+)kr Fees (-?[\d,.]+)kr/)||[];
  const [,last]=text.match(/Ending balance [A-Za-z]+ \d+, \d{4} UTC ([\d,.]+)kr/)||[];
  const period=y+'-'+String(month).padStart(2,'0');
  const payouts=usdFormat(text.match(/Total payouts (-?[\d,.]+)kr/)[1]);
  const row={period,opening:usdFormat(first),gross:usdFormat(gross),fees:-usdFormat(fees),closing:usdFormat(last)};
  requireValue(row.opening+row.gross-row.fees+payouts===row.closing);
  return row;
}
function benifex(rows,org) {
  const lines=rows.map(r=>{
    requireValue(String(r['utställande bolags organisationsnummer']).replace(/[\s-]/g,'')===org,'Fel bolag i självfaktureringen.');
    const period=date(r['kostnadsbärande datum']).slice(0,7), due=date(r['förfallodatum']);
    const invoice=cents(r['belopp faktura inklusive moms']), direct=cents(r['belopp direktbetalning (inkl. moms)']);
    const fee=cents(r['avgift direktbetalning']), net=cents(r['belopp direktbetalning minus avgift (inkl. moms)']);
    const id=r.ordernummer,batch=r['självfakturaomgång'];
    requireValue(id && batch && invoice>=0 && direct>=fee && fee>=0 && direct-fee===net && invoice+net===cents(r['total utbetalning']));
    return {period,due,invoice,direct,fee,net,id,batch};
  });
  const {period,due,batch}=lines[0];
  requireValue(lines.every(l=>l.period===period && l.due===due && l.batch===batch));
  return {period,due,orders:lines.map(l=>l.id),invoice:sum(lines,'invoice'),direct:sum(lines,'direct'),fee:sum(lines,'fee')};
}
function epassi(text) {
  const [,day,start,end]=text.match(/Specifikation \(Epassi\) Datum: ([\d.]+) Period: ([\d.]+) - ([\d.]+)/i)||[];
  const [,gross,net,tax,service,vat,paid]=text.match(/Totalsumma ([\d.,]+) ([\d.,]+) ([\d.,]+) ([\d.,]+) ([\d.,]+) ([\d.,]+)/i)||[];
  const fee=cents(service)+cents(vat);
  requireValue(date(start).slice(0,7)===date(end).slice(0,7) && cents(gross)===cents(net)+cents(tax) && cents(gross)-fee===cents(paid));
  return {period:date(start).slice(0,7),due:date(day),gross:cents(gross),fee};
}
function annual(text,org) {
  requireValue(text.replace(/[\s-]/g,'').includes(org),'Kontrollera organisationsnumret i årsredovisningen.');
  const [,year]=text.match(/Balansräkning (?:Not )?(\d{4})-12-31/i)||[];
  const amount=key=>cents(text.match(new RegExp(key+'(?: [0-9])? ([0-9]{1,3}(?: [0-9]{3})*) (?=Summa)','i'))?.[1]);
  requireValue(year,'Hittar inget kalenderårsbokslut i PDF-filen.');
  return {year,receivables:amount('Kundfordringar'),cash:amount('Kassa och bank')};
}

export async function scanHistory(file,statement,organization,onProgress=()=>{}) {
  const org=String(organization).replace(/[\s-]/g,'');
  requireValue(/^\d{10}$/.test(org),'Kontrollera företagets organisationsnummer.');
  requireValue(file?.size && file.size<=50e6 && /\.zip$/i.test(file.name),'Välj en ZIP-fil på högst 50 MB.');
  let entries;
  try { entries=Object.entries(unpack(new Uint8Array(await file.arrayBuffer()))); }
  catch { throw Error('Kan inte öppna arkivet. Använd en okrypterad ZIP med högst 1 200 poster, 16 MB per fil och 100 MB uppackat.'); }
  const hashes=new Set(),orders=new Set(),numbers=new Set(),invoices=new Set(),statements=[],stripeRows=[],sales=[];
  const files=[],costs={},errors=[];
  let closing=null,duplicates=0,epassiXls=0;
  if(statement?.size) {
    requireValue(statement.size<=15e6 && /\.pdf$/i.test(statement.name),'Välj en årsredovisning i PDF på högst 15 MB.');
    closing=annual(await pdfText(new Uint8Array(await statement.arrayBuffer()),40),org);
  }
  entries.sort(([a],[b])=>a<b?-1:a>b?1:0);
  for(const [path,bytes] of entries) {
    const name=path.normalize('NFC').replaceAll('\\','/');
    if(name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(name)) continue;
    onProgress(files.length+1,entries.length);
    let status='Ej identifierad';
    const hash=await digest(bytes);
    try {
      if(hashes.has(hash)){duplicates++;status='Dubblett';}
      else {
        hashes.add(hash);
        if(/\.xlsx$/i.test(name)){
          const {labels,rows}=sheet(bytes);
          if(labels.includes('självfakturaomgång')){
            const batch=benifex(rows,org);
            requireValue(new Set(batch.orders).size===batch.orders.length && !batch.orders.some(id=>orders.has(id)),'Överlappande ordernummer');
            batch.orders.forEach(id=>orders.add(id));
            const {period,due,invoice,direct,fee}=batch;
            if(invoice) sales.push({period,due,gross:invoice,fee:0,type:'Benifex'});
            if(direct) sales.push({period,due:shift(period+'-28',5),gross:direct,fee,type:'Benifex Direkt'});
            status='Benifex · '+batch.orders.length+' order';
          } else if(labels.includes('amount paid') && labels.includes('number')){
            const paid=rows.filter(r=>r.status==='paid' && cents(r['amount paid'])>0);
            requireValue(paid.every(r=>r.number && !numbers.has(r.number)) && new Set(paid.map(r=>r.number)).size===paid.length,'Överlappande fakturanummer');
            paid.forEach(r=>numbers.add(r.number));
            status='Stripe · '+paid.length+' betalda fakturor';
          } else if(labels.includes('utbetalas') && labels.includes('transaktions-id')){
            epassiXls+=sum(rows.filter(r=>r['transaktions-id']).map(r=>({n:cents(r.utbetalas)})),'n');
            status='Epassi · specifikation';
          }
        } else if(/\.pdf$/i.test(name) && new TextDecoder().decode(bytes.subarray(0,5))==='%PDF-'){
          const cost=name.match(/(?:^|\/)Kostnader\/\d{4}\/[^/]+\/([^/]+)\//i);
          const inv=name.match(/\/Stripe\/Fakturor\/Invoice-([^/]+)\.pdf$/i);
          if(cost){
            const vendor=['OpenAI','Google Ads','Bubble.io','Telefon','TryggHansa','One.com'].find(x=>x.toLowerCase()===cost[1].toLowerCase())||'Övrigt';
            costs[vendor]=(costs[vendor]||0)+1;
            status='Kostnad · '+vendor;
          } else if(/\/Benif(?:y|ex)\/[^/]*_summary\.pdf$/i.test(name)){
            status='Benifex · sammanställning, endast inventerad';
          } else if(/\/Stripe\/Fakturor\/Receipt-/i.test(name)){
            const ids=new Set((await pdfText(bytes)).replace(/\s*\0\s*/g,'-').match(/\b[A-Za-z0-9]{8}-\d{4}\b/g)||[]);
            requireValue(ids.size===1 && !invoices.has([...ids][0]));
            invoices.add([...ids][0]);status='Stripe · kvitto';
          } else if(inv){
            requireValue(!invoices.has(inv[1]),'Flera PDF-filer för samma fakturanummer');
            invoices.add(inv[1]);status='Stripe · faktura';
          } else {
            const t=await pdfText(bytes,/kontoutdrag/i.test(name)?15:1);
            if(/Kontohavare/i.test(t) && /Ingående saldo/i.test(t)){
              const day=bank(t,org);
              requireValue(!statements.some(b=>b.start===day.start),'Överlappande kontoutdrag');
              statements.push(day); status='SEB · '+day.start.slice(0,7);
            } else if(t.includes('Balance summary')){
              const s=stripe(t);
              requireValue(!stripeRows.some(r=>r.period===s.period),'Överlappande Stripe-rapport');
              stripeRows.push(s);status='Stripe · '+s.period;
            } else if(/Specifikation \(Epassi\)/i.test(t)){
              const s=epassi(t);
              requireValue(!sales.some(r=>r.type==='Epassi' && r.period===s.period),'Flera avräkningar för samma månad');
              sales.push({...s,type:'Epassi'});status='Epassi · '+s.period;
            } else if(/Självfakturor för/i.test(t))status='Benifex · sammanställning';
            else if(/årsredovisning/i.test(t) && !closing){
              closing=annual(await pdfText(bytes.slice(),40),org);status='Årsredovisning';
            }
          }
        }
        if(status==='Ej identifierad') errors.push(files.length);
      }
    } catch(e) {
      status='Kontrollera filen';
      if(/bolag/i.test(e.message))throw Error('Ett underlag hör till ett annat företag eller saknar verifierbart organisationsnummer. Kontrollera arkivet.');
      if(/[Öö]verlappande|Flera |Kontrollera format/.test(e.message))status=e.message;
      errors.push(files.length);
    }
    files.push({name,status});
  }
  requireValue(statements.length || orders.size,'Hittar inget SEB-utdrag eller Benifex-underlag för det valda företaget.');
  statements.sort((a,b)=>a.start.localeCompare(b.start));
  stripeRows.sort((a,b)=>a.period.localeCompare(b.period));
  const year=closing?.year||statements.at(-1)?.start.slice(0,4)||sales.map(s=>s.period.slice(0,4)).sort().at(-1);
  requireValue(!closing || statements.some(b=>b.start.startsWith(year)) || sales.some(s=>s.period.startsWith(year)),'Årsredovisningen avser ett annat år än underlagen.');
  const banks=statements.filter(r=>r.start.slice(0,4)<=year), sr=stripeRows.filter(r=>r.period.startsWith(year));
  const yearEnd=year+'-12-31',last=banks.at(-1),lastStripe=sr.at(-1);
  const gaps=banks.filter((b,i)=>i && (b.opening!==banks[i-1].closing||shift(banks[i-1].end,1)!==b.start)).length;
  const stripeGaps=sr.filter((r,i)=>i && (r.opening!==sr[i-1].closing||Number(sr[i-1].period.slice(5))+1!==Number(r.period.slice(5)))).length;
  const bankRows=banks.flatMap(b=>b.items);
  const report={version:1,year,closing,count:files.length,unique:hashes.size,duplicates,errors:errors.length,costs,
    bank:{months:banks.length,start:banks[0]?.start||null,end:last?.end||null,gaps,balance:last?.end===yearEnd?last.closing:null,
      credits:bankRows.filter(b=>b.amount>0 && b.kind!=='other'),transactions:bankRows.length},
    stripe:{months:sr.length,gaps:stripeGaps,balance:lastStripe?.period===year+'-12'?lastStripe.closing:null,
      gross:sum(sr,'gross'),fees:sum(sr,'fees'),paid:numbers.size,pdfs:invoices.size,paired:[...numbers].filter(n=>invoices.has(n)).length},
    orders:orders.size,epassiXls,sales:sales.filter(s=>s.period.startsWith(year)).sort((a,b)=>a.period.localeCompare(b.period)||a.type.localeCompare(b.type))};
  requireValue(!report.sales.some(s=>s.gross<=s.fee),'Kontrollera avräkningarnas belopp.');
  requireValue(report.sales.length<=500 && JSON.stringify(report).length<=180000,'Dela upp avstämningen i mindre arkiv.');
  const fingerprint=await digest(new TextEncoder().encode(JSON.stringify([org,[...hashes].sort(),closing,report])));
  return {report,files,errors,fingerprint};
}

// Read a single-column annual statement into a local comparison only.
export async function previewOpening(file,organization,startYear) {
  requireValue(file?.size && file.size<=15e6 && /\.pdf$/i.test(file.name),'Välj en årsredovisning i PDF på högst 15 MB.');
  const org=String(organization).replace(/[\s-]/g,'');
  requireValue(/^\d{10}$/.test(org),'Kontrollera företagets organisationsnummer.');
  const raw=await pdfText(new Uint8Array(await file.arrayBuffer()),40);
  return parseOpening(raw,org,startYear);
}
export function parseOpening(raw,org,startYear) {
  const text=raw.replace(/[\s\u200b]+/g,' ').replace(/−/g,'-').trim();
  const format='Kan inte läsa alla belopp säkert. Använd en svensk årsredovisning i hela kronor med en enda beloppskolumn och bokslut den 31 december.';
  const ids=[...text.matchAll(/Org\.?\s*nr\.?\s*:?\s*(\d{6})[- ]?(\d{4})\b/gi)];
  requireValue(ids.length && ids.every(m=>m[1]+m[2]===org),'Organisationsnumret i årsredovisningen måste stämma med valt företag.');
  const year=String(Number(startYear)-1), end=year+'-12-31';
  const sections=text.split(/Balansräkning (?:Not )?(?=\d{4}-12-31)/i);
  requireValue(sections.length>1 && sections.slice(1).every(s=>s.startsWith(end+' ')),'Välj årsredovisningen för året som slutar '+end+'.');
  const balance=sections.slice(1).join(' ');
  requireValue(!/\b(?:tkr|ksek|msek|tusental)\b/i.test(balance) && !/\d{4}-12-31 \d{4}-12-31/.test(balance),format);
  function amount(source,label) {
    const matches=[...source.matchAll(new RegExp('(?<!summa)(?<!skatt på)(?:^| )'+label+String.raw` (-?(?:\d{1,3}(?: \d{3})+|\d+))(?= [^\d-]|$)`,'gi'))];
    requireValue(matches.length===1,format);
    return cents(matches[0][1]);
  }
  const value=label=>amount(balance,label);
  const a={cash:value('Kassa och bank'),receivables:value('Kundfordringar'),shareCapital:value('Aktiekapital'),
    result:value('Årets resultat'),taxLiabilities:value('Skatteskulder'),otherLiabilities:value('Övriga skulder'),
    accruals:value('Upplupna kostnader och förutbetalda intäkter')};
  const sourceTotal=value('SUMMA TILLGÅNGAR');
  requireValue(sourceTotal===value('SUMMA EGET KAPITAL OCH SKULDER') && a.cash+a.receivables===sourceTotal &&
    a.shareCapital+a.result+a.taxLiabilities+a.otherLiabilities+a.accruals===sourceTotal,format);
  const openingDraft={version:1,unit:'SEK',status:'preliminary',sourceTotal,amounts:a,sourceDate:end,asOf:startYear+'-01-01'};
  const income=sections[0].trim().split(/Resultaträkning (?:Not )?/i).at(-1);
  if(income.includes(end) && /Årets resultat/i.test(income)){
    requireValue(amount(income,'Årets resultat')===a.result,format);
    const labels=['Nettoomsättning','Summa rörelsekostnader','Summa finansiella poster','Skatt på årets resultat'];
    if(labels.every(label=>income.includes(label))){
      const parts=labels.map(label=>amount(income,label));
      if(parts.reduce((s,n)=>s+n,0)===a.result)openingDraft.resultParts=parts;
    }
  }
  return {year,closing:{year,cash:a.cash,receivables:a.receivables},openingDraft};
}

// Local extraction. Never pass document text, amounts or company identifiers to the account adviser.
const openingLabels=[
  ['cash','Kassa och bank','1',true],['receivables','Kundfordringar','1'],
  ['shareCapital','Aktiekapital','2'],['result','Årets resultat','2'],
  ['taxLiabilities','Skatteskulder','2'],['otherLiabilities','Övriga skulder','2',true],
  ['accruals','Upplupna kostnader och förutbetalda intäkter','2',true],
  ['suppliers','Leverantörsskulder','2'],['retained','Balanserat resultat','2'],
  ['otherReceivables','Övriga fordringar','1',true],['prepaid','Förutbetalda kostnader och upplupna intäkter','1',true],
  ['equipment','Inventarier, verktyg och installationer','1',true],
  ['stock','Färdiga varor och handelsvaror','1',true],['loans','Skulder till kreditinstitut','2',true],
];
export function savedRows(values){
  return openingLabels.filter(([k])=>Number.isSafeInteger(values[k]) && values[k]!==0)
    .map(([k,label,side,group])=>({key:k,label,side,group:!!group,amount:values[k]*(side==='1'?1:-1)}));
}
export async function annualRows(file,organization,startYear){
  requireValue(file?.size && file.size<=15e6 && /\.pdf$/i.test(file.name),'Välj en PDF på högst 15 MB.');
  const org=String(organization).replace(/[\s-]/g,'');
  const raw=await pdfText(new Uint8Array(await file.arrayBuffer()),40);
  return parseAnnualRows(raw,org,startYear);
}
export function parseAnnualRows(raw,org,startYear){
  const text=raw.replace(/[\s\u200b]+/g,' ').replace(/−/g,'-').trim();
  const ids=[...text.matchAll(/Org\.?\s*(?:nr|nummer)\.?\s*:?\s*(\d{6})[- ]?(\d{4})\b/gi)];
  requireValue(/^\d{10}$/.test(org) && ids.length && ids.every(m=>m[1]+m[2]===org),'Kontrollera organisationsnumret i årsredovisningen.');
  const sections=text.split(/Balansräkning (?:Not )?(?=\d{4}-12-31)/i).slice(1);
  const end=(startYear-1)+'-12-31';
  requireValue(sections.length && sections.every(x=>x.startsWith(end+' ')),'Välj en läsbar årsredovisning med bokslut '+end+'.');
  const unsupported='Beloppen kan inte läsas säkert. Använd en balansräkning i hela kronor med en beloppskolumn eller välj SIE.';
  const balance=sections.join(' ').split(/(?<=\d) (?:Noter\b|Årsstämmoprotokoll)/i)[0];
  requireValue(!/\b(?:tkr|ksek|msek|tusental)\b|\d{4}-12-31 \d{4}-12-31/i.test(balance),unsupported);
  function get(label,required=false){
    const hits=[...balance.matchAll(new RegExp('(?<!summa)(?:^| )'+label+' (-?(?:\\d{1,3}(?: \\d{3})+|\\d+))(?= [^\\d-]|$)','gi'))];
    requireValue(hits.length<=1 && (!required||hits.length===1),unsupported);
    return hits.length?cents(hits[0][1]):0;
  }
  const total=get('SUMMA TILLGÅNGAR',true);
  const vals=Object.fromEntries(openingLabels.map(([k,label])=>[k,get(label)]));
  const rows=savedRows(vals);
  requireValue(total>0 && total===get('SUMMA EGET KAPITAL OCH SKULDER',true) &&
    rows.filter(x=>x.side==='1').reduce((s,x)=>s+x.amount,0)===total &&
    rows.reduce((s,x)=>s+x.amount,0)===0,unsupported);
  const income=text.split(/Balansräkning (?:Not )?(?=\d{4}-12-31)/i)[0].split(/Resultaträkning (?:Not )?(?=\d{4}-)/i);
  if(income.length>1){
    const results=[...income.at(-1).trim().matchAll(/(?<!skatt på )Årets resultat (-?\d+(?: \d{3})*)(?= [^\d]|$)/gi)];
    if(results.length)requireValue(cents(results.at(-1)[1])===vals.result,unsupported);
  }
  return rows;
}

// Read December closing figures locally. Never infer one account from the remainder.
export async function openingStatements(files,organization,year){
  requireValue(files.length>=1 && files.length<=2,'Välj ett SEB-utdrag och/eller en Stripe-rapport.');
  const result={};
  for(const file of files){
    requireValue(file.size && file.size<=15e6 && /[.]pdf$/i.test(file.name),'Välj en PDF på högst 15 MB.');
    const text=await pdfText(new Uint8Array(await file.arrayBuffer()),15);
    if(text.includes('Balance summary')){
      requireValue(!('stripe' in result) && text.includes('Ending balance Dec 31, '+(year-1)+' UTC'),'Välj Stripes decemberutdrag för '+(year-1)+'.');
      const s=stripe(text);
      requireValue(s.period===year-1+'-12');
      result.stripe=s.closing;
    }else{
      const b=bank(text,String(organization).replace(/[^0-9]/g,''));
      requireValue(!('bank' in result) && b.end===year-1+'-12-31','Välj SEB:s decemberutdrag för '+(year-1)+'.');
      result.bank=b.closing;
    }
  }
  return result;
}
