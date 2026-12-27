function normalizeDay(raw) {
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})[-/.]?(\d\d)[-/.]?(\d\d)$/) || s.match(/^(\d\d)[-/.](\d\d)[-/.](\d{4})$/);
  if (!m) throw Error('Kontrollera datumkolumnen.');
  let d = m[1].length === 4 ? m.slice(1).join('-') : m.slice(1).reverse().join('-');
  if (new Date(d).toISOString().slice(0, 10) !== d) throw Error('Datumet är ogiltigt.');
  return d;
}
function bankColumns(headers) {
  const keys = headers.map((v) =>
    String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_"-]+/g, ''),
  );
  const find = (...patterns) => {
    for (const re of patterns) {
      const i = keys.findIndex((key) => re.test(key));
      if (i !== -1) return String(i);
    }
    return '';
  };
  const debit = find(/^(uttag|debet|debit)/, /debet/);
  const credit = find(/^(insattning|kredit|credit)/, /kredit/);
  const amount = find(/^(belopp|amount)(sek|\(sek\))?$/) || (debit && credit ? '' : find(/belopp|amount/));
  return {
    day: find(
      /^(bokford|bokfortdatum|bokforddatum|bokforingsdatum|bokforingsdag|bokningsdatum|bookingdate)$/,
      /^(datum|date)$/,
      /datum|date/,
    ),
    reference: find(/^text$/, /text|ref|namn|beskriv|meddelande|forklaring/),
    amount,
    debit: amount ? '' : debit,
    credit: amount ? '' : credit,
    balance: find(/^bokfortsaldo$/, /saldo|balance/),
    currency: find(/^(valuta|currency)$/),
  };
}
function isBankHeader(cells) {
  const cols = bankColumns(cells);
  return !!(cols.day && (cols.amount || (cols.debit && cols.credit)));
}
function csvRows(text) {
  let rows = [],
    line = [],
    value = '',
    quoted = false,
    lines = text.split(/\r?\n/),
    header = lines.find((line) => isBankHeader(line.split(/[;,\t]/))) || lines[0],
    sep = header.includes(';') ? ';' : header.includes('\t') ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === sep || c === '\n')) {
      line.push(value.trim());
      value = '';
      if (c === '\n') {
        rows.push(line);
        line = [];
      }
    } else value += c;
  }
  if (quoted) throw Error('Ofullständig CSV-fil.');
  if (value || line.length) rows.push([...line, value.trim()]);
  return rows.filter((r) => r.some(Boolean));
}
async function previewBank(raw, cols) {
  let known = new Set(data('bank_rows').map((r) => r.fingerprint)),
    rows = [],
    repeat = new Map();
  for (let r of raw) {
    const cell = (k) => String(r[cols[k]] ?? '').trim(),
      day = normalizeDay(cell('day')),
      reference = cell('reference'),
      amount =
        cols.amount !== ''
          ? ore(cell('amount'))
          : ore(cell('credit') || 0) - Math.abs(ore(cell('debit') || 0)),
      balance = cell('balance') ? ore(cell('balance')) : null;
    if (cols.amount === '' && ore(cell('credit') || 0) && ore(cell('debit') || 0))
      throw Error('Både debet och kredit på samma bankrad.');
    if (!reference || !amount) throw Error('Kontrollera referens och belopp.');
    let key = [day, reference.toLowerCase(), amount].join('|');
    repeat.set(key, (repeat.get(key) || 0) + 1);
    let fingerprint = await hashBytes(new TextEncoder().encode(key + '|' + repeat.get(key)));
    rows.push({
      day,
      reference,
      amount,
      balance,
      fingerprint,
      currency: 'SEK',
      duplicate: known.has(fingerprint),
    });
  }
  if (rows[0]?.day > rows.at(-1)?.day) rows.reverse();
  for (let [i, r] of rows.entries()) {
    r.position_no = i;
    const prev = rows[i - 1];
    if (prev && r.balance !== null && prev.balance !== null && r.balance !== prev.balance + r.amount)
      throw Error('Kontrollera saldot på rad ' + (i + 2) + '.');
  }
  return rows;
}
function stripeSettlement(payout) {
  const members = payout.source_id
    ? data('stripe_rows').filter((t) => t.id !== payout.id && t.payout_id === payout.source_id)
    : [];
  const difference = total(members, (t) => t.net) + payout.net;
  const linked =
    (payout.payout_id && payout.payout_id !== payout.source_id) ||
    members.some((t) => t.kind === 'payout' || t.currency !== payout.currency);
  const pending = members.filter((t) => !t.voucher_id).length;
  const reason = linked
    ? 'Sammanlänkade utbetalningar'
    : !members.length
      ? 'Underlag saknas'
      : difference
        ? 'Differens'
        : pending
          ? pending + ' kvar att bokföra'
          : '';
  return { members, difference, reason, ready: !reason };
}
function stripeCandidates() {
  const deposits = data('bank_rows').filter(
    (b) => !b.dismissed && b.currency === 'SEK' && b.amount > 0 && b.allocated === 0,
  );
  const payouts = data('stripe_rows').filter(
    (s) => s.kind === 'payout' && !s.bank_id && s.currency === 'sek' && s.net < 0,
  );
  const matches = [];
  for (const p of payouts) {
    for (const b of deposits) {
      if (b.amount !== -p.net || b.day < p.day || b.day > plusDays(p.day, 8)) continue;
      matches.push({ p, b });
    }
  }
  return matches.filter(({ p, b }) => matches.filter((x) => x.p.id === p.id || x.b.id === b.id).length === 1);
}
function targets() {
  const used = new Set(data('matches').map((x) => x.voucher_id));
  return [
    ...openInvoices().map((i) => ({
      id: i.id,
      kind: 'invoice',
      day: i.day,
      ref: i.number,
      party: i.customer.name,
      amount: i.total - i.paid,
    })),
    ...openBills().map((i) => ({
      id: i.id,
      kind: 'bill',
      day: i.day,
      ref: i.reference,
      party: i.party,
      amount: (i.total - i.paid) * (i.kind === 'incoming' ? 1 : -1),
    })),
    ...data('vouchers')
      .filter((v) => !used.has(v.id) && journal(v.id).some((e) => e.account === '1930'))
      .map((v) => ({
        id: v.id,
        kind: 'voucher',
        ref: v.series + v.number,
        day: v.day,
        party: v.title,
        amount: total(
          journal(v.id).filter((e) => e.account === '1930'),
          (e) => e.amount,
        ),
      })),
    ...data('stripe_rows')
      .filter((s) => s.kind === 'payout' && !s.bank_id && s.currency === 'sek' && stripeSettlement(s).ready)
      .map((s) => ({
        id: s.id,
        kind: 'payout',
        day: s.day,
        ref: s.source_id,
        party: 'Stripe',
        amount: -s.net,
      })),
  ];
}
function bankHold(id) {
  return data('bank_suggestions').find(s=>s.workspace_id===S.w && s.bank_id===id && s.auto_hold===true);
}
function proposals() {
  const candidates = stripeCandidates(),
    opts = targets(),
    result = [];
  for (let b of data('bank_rows').filter((x) => !x.dismissed && x.allocated === 0 && x.currency === 'SEK')) {
    let list = opts.filter(
      (t) =>
        t.amount === b.amount &&
        (t.kind !== 'payout' || candidates.some((x) => x.p.id === t.id && x.b.id === b.id)) &&
        b.day >= t.day &&
        Date.parse(b.day) - Date.parse(t.day) <= 86400000 * 100 &&
        (b.reference.toLowerCase().includes(t.party.toLowerCase()) ||
          (t.ref && b.reference.split(/\s+/).includes(t.ref)) ||
          (t.kind === 'payout' && /stripe/i.test(b.reference) && b.day <= plusDays(t.day, 8))),
    );
    if (list.length === 1) result.push({ b, t: list[0] });
  }
  return result.filter((x) => !bankHold(x.b.id) && result.filter((y) => y.t.id === x.t.id).length === 1);
}
