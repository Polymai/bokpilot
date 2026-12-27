// A correction is a separate document. The original paper, PDF and totals are never rebuilt from it.
const textHistory = (id) => data('invoice_corrections').filter(x => x.invoice_id === id)
  .sort((a,b) => a.revision - b.revision);
const correctionDay = (r) => new Date(r.created_at).toLocaleDateString('sv-SE', {timeZone:'Europe/Stockholm'});
const textLabel = key => key === 'memo' ? 'Meddelande och villkor' : 'Beskrivning på rad ' + (Number(key) + 1);
function currentTexts(invoice, history) {
  const values = {memo: invoice.memo || ''};
  invoice.lines.forEach((l,n) => values[n] = l.name);
  for (const r of history) for (const [k,v] of Object.entries(r.changes)) values[k] = v.after;
  return values;
}
actions.duplicateInvoice = id => {
  const x = findRow('invoices',id);
  if (!write() || !x || x.kind !== 'invoice') return;
  const text = currentTexts(x, textHistory(id));
  const customer = data('contacts').find(c => c.id === x.customer_id && !c.archived);
  const day = today();
  openEditor({
    kind:'invoice', customer_id:customer?.id || '', customer, day,
    due:plusDays(day, customer?.terms ?? 30), memo:text.memo,
    lines:x.lines.map((l,n) => ({...l, name:text[n]})), total:x.total,
    copiedFrom:x.number || 'utkast',
  });
};
function correctionHistory(x, history) {
  if (!history.length) return '';
  return '<h3>Texträttelser</h3><p>Originalet visas oförändrat. Öppna en rättelse för att skriva ut den eller spara som PDF.</p>' +
    history.slice().reverse().map(r => row(link('invoices/' + r.id,'Rättelse ' + r.revision + ' · ' + correctionDay(r)))).join('');
}
actions.correctInvoice = id => {
  const x = findRow('invoices',id);
  if (!book() || !x || x.kind !== 'invoice' || !['issued','partial','paid'].includes(x.status)) return;
  const history = textHistory(id), texts = currentTexts(x,history);
  dialog('Korrigera faktura ' + x.number, formBox('correctInvoice',
    '<p>Ändra texten nedan. En separat rättelse sparas i historiken. Originalet, beloppen, momsen och betalningen är oförändrade. Inget skickas automatiskt.</p>' +
    '<input type="hidden" name="expected" value="' + history.length + '">' +
    Object.entries(texts).map(([key,value]) =>
      '<label>' + textLabel(key) + '<textarea name="' + key + '" rows="3" maxlength="4000" ' +
      (key === 'memo' ? '' : 'required') + '>' + esc(value) + '</textarea></label>').join(''),
    'Spara texträttelse', id));
};
forms.correctInvoice = async ({expected,...fields},f) => {
  const w = S.w, invoice = f.dataset.id, edits = {};
  for (const el of $$('textarea',f)) {
    if (el.value !== el.defaultValue) edits[el.name] = fields[el.name];
  }
  if (!Object.keys(edits).length) throw Error('Ändra minst en text innan du sparar.');
  const id = await unwrap(db.rpc('correct_invoice_text', {
    w, invoice, expected:Number(expected), edits, token:requestId(f),
  }).abortSignal(AbortSignal.any([S.controller.signal,S.busy.signal])));
  if (S.w !== w) return;
  await refresh();
  if (S.w !== w) return;
  $('#modal').close();
  go('invoices/' + id);
};
function correctionDetail(r) {
  const x = findRow('invoices',r.invoice_id);
  if (!x) return empty('Ursprungsfakturan kunde inte hämtas.');
  const name = invoiceFilename(x) + '-Rattelse-' + r.revision;
  const body = Object.entries(r.changes).map(([key,v]) =>
    '<section class="corrected-field"><h3>' + textLabel(key) + '</h3><small>Tidigare text</small><p>' + esc(v.before || '–') +
    '</p><small>Ny text</small><p><strong>' + esc(v.after || '–') + '</strong></p></section>').join('');
  return row(link('invoices/' + x.id,'Till faktura ' + x.number,'ArrowLeft')) +
    '<div class="row invoice-actions" data-print-title="' + esc(name) + '">' +
    btn('print','Skriv ut eller spara som PDF','','primary','Printer') + '</div>' +
    grid('<article class="paper correction-paper"><small>' + esc(x.seller.name) + ' · ' + esc(x.seller.org) +
      '</small><h2>Texträttelse ' + r.revision + '</h2><p>Faktura ' + esc(x.number) + ' daterad ' + esc(x.day) +
      '<br>Mottagare ' + esc(x.customer.name) + '<br>Rättelsedatum ' + correctionDay(r) + '</p>' + body +
      '<p>Den här rättelsen hör till faktura ' + esc(x.number) + '. Belopp och moms är oförändrade. Ingen ny betalning begärs.</p></article>',
      panel('Till kunden','<p>Spara rättelsen som PDF i utskriftsdialogen och skicka den tillsammans med originalfakturan. Inget har skickats automatiskt.</p>'));
}
