async function finance(action, p, k = crypto.randomUUID()) {
  return unwrap(
    db
      .rpc('finance', { w: S.w, action, p, k })
      .abortSignal(
        AbortSignal.any([
          S.controller.signal,
          AbortSignal.timeout(45000),
          ...(S.busy ? [S.busy.signal] : []),
        ]),
      ),
  );
}
async function commit(action, p, k, after) {
  let w = S.w;
  const r = await finance(action, p, k);
  if (S.w !== w) return;
  await refresh();
  $('#modal').close();
  S.form = null;
  render();
  notify('Sparat');
  if (after) await after(r);
  return r;
}
function journal(id) {
  return data('entries').filter((e) => e.voucher_id === id);
}
function controls(start = period()[0], end = period()[1]) {
  const inside = (x) => x.day >= start && x.day <= end;
  return [
    ...data('bank_rows')
      .filter((x) => inside(x) && Math.abs(x.amount) !== x.allocated)
      .map((x) => ['bank', 'Bankrad utan full matchning', x.reference, x.day]),
    ...data('documents')
      .filter((x) => inside(x) && x.status === 'pending')
      .map((x) => ['review/' + x.id, 'Granska underlag', x.name, x.day]),
    ...data('stripe_rows')
      .filter((x) => inside(x) && !x.voucher_id)
      .map((x) => ['stripe', 'Stäm av betalning', x.reference, x.day]),
    ...data('vouchers')
      .filter((x) => inside(x) && x.source === 'manual' && !x.document_id)
      .map((x) => ['accounting/' + x.id, 'Kontrollera verifikation utan bilaga', x.title, x.day]),
  ];
}
