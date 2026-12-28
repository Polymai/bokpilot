// Read the specification locally. Keep only the invoice fields, never employee data.
const partyKey = (name) => String(name || '').toLowerCase().replace(/[\s.,-]/g, '');
const externalParty = (party) => partyKey(party) === partyKey(company().name) ? '' : party;
function selfBillingSummary(doc, r) {
  return ['sales', 'in'].includes(doc.category) &&
    /självfaktur|self.billing/i.test([r?.reason, r?.warning, r?.evidence, doc.name].join(' '));
}
function selfBillingIssue(doc, r) {
  if (doc.settlement_spec) return '';
  if (selfBillingSummary(doc, r)) return 'Komplettera med fakturaspecifikationen i Excel för att kontrollera köpare och exakt moms.';
  if (r?.kind === 'settlement') return 'Stäm av avgifter och nettoutbetalning mot banken.';
  if (r?.kind === 'incoming' && !externalParty(r.party)) return 'Köparens namn saknas på underlaget.';
  return '';
}
async function readBillingWorkbook(file) {
  if (!file || !/\.xlsx$/i.test(file.name) || !file.size || file.size > 5000000)
    throw Error('Välj en Excel-specifikation (.xlsx) på högst 5 MB.');
  const xl = await import('../../assets/xlsx.mjs');
  const bytes = await file.arrayBuffer();
  if (new DataView(bytes).byteLength < 4 || new DataView(bytes).getUint32(0) !== 0x504b0304)
    throw Error('Välj en Excel-arbetsbok i formatet .xlsx.');
  const wb = xl.read(bytes, { type: 'array', cellHTML: false, sheetRows: 1002 });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (wb.SheetNames.length !== 1 || !sheet?.['!ref'] || sheet['!fullref'] || wb.Workbook?.WBProps?.date1904 ||
      xl.utils.decode_range(sheet['!ref']).e.c > 100)
    throw Error('Välj en specifikation med ett blad och högst 1 000 rader.');
  const [head, ...rows] = xl.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: true });
  const labels = head.map((v) => String(v).trim().toLowerCase());
  const col = (label) => {
    const i = labels.indexOf(label);
    if (i < 0 || labels.lastIndexOf(label) !== i) throw Error('Kontrollera kolumnen ' + label + ' i specifikationen.');
    return i;
  };
  const batch = col('självfakturaomgång');
  const batches = [...new Set(rows.map(r => String(r[batch]).trim()).filter(Boolean))];
  if (!batches.length || rows.some(r => !String(r[batch]).trim() && String(r[col('fakturanummer')]).trim()))
    throw Error('Specifikationen saknar omgångsnummer på en eller flera rader.');
  return { batches, read(summary, org) {
  if (!summary?.reference?.trim() || summary.reference.trim().length < 4 || summary.currency !== 'SEK')
    throw Error('Sammanställningen behöver en omgångsreferens och valuta SEK.');
  const selected = rows.filter(r => String(r[batch]).trim() === summary.reference.trim());
  if (!selected.length) throw Error('Omgångsnumret stämmer inte med sammanställningen.');
  const refs = new Set();
  const lines = selected.map(line => {
  const rowIndex = rows.indexOf(line) + 1;
  const value = (label) => {
    const i = col(label);
    if (sheet[xl.utils.encode_cell({r: rowIndex, c: i})]?.f) throw Error('Specifikationen innehåller en formel i en fakturauppgift.');
    return String(line[i]).trim();
  };
  const numeric = (label) => ore(value(label));
  const digits = (s) => s.replace(/[\s-]/g, '');
  const customerOrg = digits(value('organisationsnummer'));
  const party = value('företag'), reference = value('fakturanummer');
  if (digits(value('utställande bolags organisationsnummer')) !== org ||
      !/^\d{10}$/.test(customerOrg) || customerOrg === org || party.length < 2 || !externalParty(party) ||
      reference.length < 3 || !/^självfaktura(omgång)?$/i.test(value('fakturatyp')))
    throw Error('Utställare, köpare eller fakturanummer kan inte verifieras.');
  const date = (key) => {
    const v = value(key);
    if (!/^\d{5}$/.test(v)) return normalizeDay(v);
    const d = xl.SSF.parse_date_code(Number(v));
    return normalizeDay([d.y, String(d.m).padStart(2,'0'), String(d.d).padStart(2,'0')].join('-'));
  };
  const day = date('fakturadatum'), due = date('förfallodatum');
  if (day !== summary.day || due < day) throw Error('Fakturadatum eller förfallodatum stämmer inte.');
  const rates = labels.filter((k) => k.startsWith('moms faktura'));
  const vat = Number(rates[0]?.match(/^moms faktura (6|12|25)%$/)?.[1]);
  const account = ({ 25:'3001', 12:'3002', 6:'3003' })[vat];
  if (rates.length !== 1 || !account || !data('accounts').some((a) => a.code === account))
    throw Error('Ingen entydig momssats med tillhörande försäljningskonto hittades.');
  const total = numeric('belopp faktura inklusive moms'), net = numeric('belopp faktura exklusive moms');
  const tax = numeric(rates[0]);
  if (refs.has(partyKey(reference))) throw Error('Flera fakturarader har samma nummer. Kontrollera dubbletter.');
  refs.add(partyKey(reference));
  if (total <= 0 || total !== net + tax || tax !== Math.round(total * vat / (100 + vat)) ||
      numeric('belopp direktbetalning (inkl. moms)') !== 0 || numeric('avgift direktbetalning') !== 0 ||
      numeric('total utbetalning') !== total || summary.fee || summary.netPayout || summary.kind === 'sale')
    throw Error('Belopp, avgifter eller betalning behöver utredas. Ingenting har registrerats.');
  return { party, reference, day, due, total, tax, vat, account, buyer:customerOrg, seller:digits(org) };
  });
  const sum = key => lines.reduce((n,x) => n+x[key],0);
  if (!Number.isFinite(summary.total) || !Number.isFinite(summary.tax) ||
      Math.abs(sum('total') - Math.round(summary.total * 100)) > 50 ||
      Math.abs(sum('tax') - Math.round(summary.tax * 100)) > 50)
    throw Error('Specifikationens totalsumma eller moms stämmer inte med rapporten.');
  return lines;
  }};
}
async function readSelfBilling(file, summary, org) {
  const lines = (await readBillingWorkbook(file)).read(summary, org);
  if (lines.length !== 1) throw Error('Flera fakturarader behöver granskas separat. Välj filen under Benifex & Epassi.');
  return { ...lines[0], kind:'incoming', currency:'SEK' };
}
function selfBillingDuplicate(p) {
  return data('bills').some((b) => b.kind === 'incoming' &&
    (partyKey(b.reference) === partyKey(p.reference) ||
     (b.day === p.day && b.total === p.total && partyKey(b.party) === partyKey(p.party)))) ||
    data('invoices').some((i) => !['draft','voided'].includes(i.status) &&
      (partyKey(i.number) === partyKey(p.reference) ||
       (i.day === p.day && i.total === p.total && partyKey(i.customer?.name) === partyKey(p.party))));
}
