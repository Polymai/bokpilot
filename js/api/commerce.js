const openInvoices = () =>
    data('invoices').filter((x) => x.kind === 'invoice' && ['issued', 'partial'].includes(x.status)),
  openBills = () => data('bills').filter((x) => x.total > x.paid);
function lineTotal(x) {
  const qty = BigInt(Math.round(+x.qty * 1000)),
    discount = BigInt(Math.round(+x.discount * 100)),
    base = Number((BigInt(x.price) * qty * (10000n - discount) + 5000000n) / 10000000n);
  return { ...x, net: base, tax: Math.round((base * Number(x.vat)) / 100) };
}
function outstandingAt(end) {
  const invoices = data('invoices'),
    credits = new Set(invoices.filter((i) => i.kind === 'credit' && i.day <= end).map((i) => i.original_id));
  const paid = new Map();
  for (let x of data('settlements'))
    if (x.day <= end && x.invoice_id) paid.set(x.invoice_id, (paid.get(x.invoice_id) || 0) + x.amount);
  return invoices
    .filter((i) => i.kind === 'invoice' && !['draft','voided'].includes(i.status) && i.day <= end && !credits.has(i.id))
    .map((i) => ({ ...i, paid: paid.get(i.id) || 0 }))
    .filter((i) => i.total > i.paid);
}
const activeDocument = (d) => !d.invoice_id || findRow('invoices',d.invoice_id)?.status!=='voided';
const statusText = (x) =>
  x.is_test ? 'Testfaktura' :
  x.status === 'voided' ? 'Makulerad' : x.status === 'draft'
    ? (x.ready_to_issue ? 'Klar att skickas' : 'Utkast')
    : x.status === 'credited'
      ? 'Krediterad'
      : x.status === 'paid'
        ? 'Betald'
        : x.kind === 'invoice' && x.due < today()
          ? 'Förfallen'
          : x.status === 'partial'
            ? 'Delbetald'
            : 'Utfärdad';
