async function loadReport() {
  let [start_day, end_day] = period(),
    w = S.w;
  let r = await unwrap(
    db
      .rpc('report', { w, start_day, end_day })
      .abortSignal(AbortSignal.any([S.controller.signal, AbortSignal.timeout(30000)])),
  );
  if (w === S.w && start_day === period()[0]) S.report = r;
}
const total = (rows, f) => rows.reduce((s, x) => s + Number(f(x) || 0), 0),
  sumAccounts = (re, field = 'movement') =>
    total(
      S.report.filter((x) => re.test(x.account)),
      (x) => x[field],
    );
const resultTotals = () => ({
  income: -sumAccounts(/^3/),
  cost: sumAccounts(/^[4-7]/),
  profit: -sumAccounts(/^[3-8]/),
  cash: sumAccounts(/^19/, 'ending'),
  vat: -sumAccounts(/^26[1-4]/),
});
function ledger() {
  const ids = new Map(
    data('vouchers')
      .filter(within)
      .map((v) => [v.id, v]),
  );
  return data('entries')
    .filter((e) => ids.has(e.voucher_id))
    .map((e) => ({ ...ids.get(e.voucher_id), ...e }))
    .sort((a, b) => a.day.localeCompare(b.day));
}
