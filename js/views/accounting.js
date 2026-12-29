function voucherList(list) {
  return table(
    ['Nr', 'Datum', 'Beskrivning', 'Belopp'],
    list.map((v) => [
      link('accounting/' + v.id, v.series + v.number),
      v.day,
      esc(v.title),
      numberCell(total(journal(v.id), (l) => Math.max(0, l.amount))),
    ]),
    'Inga verifikationer för perioden.',
  );
}
function entryLine(x = {}) {
  const hint=x.missing?x.account+' · Lägg till i förslaget eller byt konto':'Välj balanskonto';
  return `<fieldset class="entry">${x.label?'<legend>'+esc(x.label)+(x.group?' · Kontrollera fördelning':'')+'</legend>':''}${select('account', 'Konto', x.opening ? [['',hint],...accountOptions().filter(([code])=>/^[12]/.test(code))] : accountOptions(), x.account)}${amount('debit', 'Debet', x.amount > 0 ? x.amount / 100 : '', 'min="0"')}${amount('credit', 'Kredit', x.amount < 0 ? -x.amount / 100 : '', 'min="0"')}${btn('remove', 'Ta bort', '', 'quiet')}</fieldset>`;
}
actions.journal = (type) => showJournal(type);
function showJournal(type, balances) {
  if(type==='opening' && (!book() || openingLock()))throw Error('Ingående balanser är låsta.');
  dialog(
    type === 'opening' ? 'Ingående balans' : 'Ny verifikation',
    formBox(
      'journal',
      (type === 'opening'
        ? field('year', 'År', S.year, 'number', 'readonly')
        : field('title', 'Beskrivning') +
          grid(
            field('day', 'Bokföringsdag', today(), 'date'),
            select(
              'document_id',
              'Underlag',
              [['', 'Utan bilaga'], ...data('documents').filter(activeDocument).map((x) => [x.id, x.name])],
              '',
              '',
            ),
          ) +
          select(
            'template',
            'Konteringsmall',
            [['', 'Egen kontering'], ...data('templates').map((x) => [x.id, x.name])],
            '',
            'data-change="template"',
          )) +
        '<div class="lines">' +
        (type==='opening' ? (balances || [{},{}]).map(x=>entryLine({...x,opening:true})).join('') :
          entryLine({ account: '1930' }) + entryLine({ account: '3001' })) +
        '</div>' +
        btn('newEntry', 'Ny rad') +
        '<output aria-live="polite">Ange debet och kredit</output><button type="submit" class="primary" disabled>'+
          (type==='opening'?'Bokför ingående balanser':'Bokför')+'</button>',
      null,
      type,
    ),
  );
  if (type==='opening') inputs.journal();
}
actions.newEntry = () => {
  $('#modal .lines').insertAdjacentHTML('beforeend', entryLine({opening:$('#modal form').dataset.id==='opening'}));
  inputs.journal();
};
changes.template = (el) => {
  $('#modal .lines').innerHTML = (findRow('templates', el.value)?.lines || [{}, {}]).map(entryLine).join('');
  inputs.journal();
};
function readEntries() {
  return $$('#modal .entry').map((el) => {
    let [d, c] = $$('input', el).map((a) => ore(a.value || 0));
    if (d && c) throw Error('Ange debet eller kredit.');
    return { account: $('select', el).value, amount: d - c };
  });
}
inputs.journal = () => {
  let b = $('#modal [type=submit]');
  b.disabled = true;
  const lines = readEntries(),
    d = total(lines, (x) => Math.max(0, x.amount)),
    c = total(lines, (x) => Math.max(0, -x.amount));
  $('#modal output').textContent =
    'Debet ' + money(d) + ' · Kredit ' + money(c) + ' · Differens ' + money(d - c);
  const opening=$('#modal form').dataset.id==='opening';
  const duplicate=opening && new Set(lines.map(x=>x.account).filter(Boolean)).size!==lines.filter(x=>x.account).length;
  if(duplicate)$('#modal output').textContent+=' · Slå ihop rader med samma konto.';
  b.disabled = d!==c || d===0 || duplicate || (opening && lines.some(x=>!x.account || !x.amount));
};
forms.journal = (p, f) => {
  if(f.dataset.id==='opening'){
    if(!book() || openingLock() || Number(p.year)!==S.year)throw Error('Kontrollera räkenskapsåret.');
    inputs.journal();
    if(f.querySelector('[type=submit]').disabled)throw Error('Kontrollera konton och belopp.');
  }
  return commit(f.dataset.id, { ...p, lines: readEntries(), document_id: p.document_id || null }, requestId(f));
};
views.accounting = () => {
  const x = findRow('vouchers', S.param);
  if (x) {
    let doc = findRow('documents', x.document_id),
      inv = data('invoices').find((i) => i.voucher_id === x.id),
      payment = data('settlements').find((z) => z.voucher_id === x.id),
      rev = data('vouchers').find((v) => v.correction === x.id);
    return (
      row(link('accounting', 'Alla verifikationer', 'ArrowLeft'), badge(x.day), badge(x.series + x.number)) +
      panel(
        x.title,
        table(
          ['Konto', 'Debet', 'Kredit', 'Momskod'],
          journal(x.id).map((e) => [
            esc(e.account),
            numberCell(Math.max(0, e.amount)),
            numberCell(Math.max(0, -e.amount)),
            esc(e.vat_code),
          ]),
        ) +
          row(
            payment?.invoice_id ? link('invoices/' + payment.invoice_id, 'Betalning av faktura') : '',
            doc ? link('review/' + doc.id, doc.name) : '',
            inv ? link('invoices/' + inv.id, 'Faktura ' + inv.number) : '',
            x.correction ? link('accounting/' + x.correction, 'Ursprung') : '',
            rev
              ? link('accounting/' + rev.id, 'Rättelse')
              : book() && x.series === 'A'
                ? btn('reverse', 'Rätta', x.id)
                : '',
          ) +
          `<p>Registrerad ${esc(x.created_at.slice(0, 10))} · ${esc(x.actor)}</p>`,
      )
    );
  }
  return (
    panel(
      'Verifikationer',
      voucherList(
        data('vouchers')
          .filter(within)
          .sort((a, b) => b.day.localeCompare(a.day)),
      ),
      book() ? btn('journal', 'Ny verifikation', 'manual', 'primary', 'Plus') : '',
    ) +
    panel(
      'Kontoplan',
      table(
        ['Konto', 'Namn', 'Momskod'],
        data('accounts')
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((a) => [a.code, esc(a.name), esc(a.vat_code)]),
      ),
      book() ? btn('account', 'Nytt konto') : '',
    )
  );
};
actions.account = () =>
  dialog(
    'Nytt konto',
    formBox(
      'account',
      field('code', 'Konto') + field('name', 'Namn') + field('vat_code', 'Momskod', '', 'text', ''),
      'Lägg till',
    ),
  );
actions.reverse = (id) =>
  dialog(
    'Motbokning',
    formBox(
      'reverse',
      field('day', 'Datum', today(), 'date') + field('title', 'Anledning till rättelse'),
      'Skapa motbokning',
      id,
    ),
  );
for (let a of ['account', 'reverse', 'year', 'rate', 'plan', 'step', 'trip'])
  forms[a] = (p, f) => commit(a, { ...p, id: f.dataset.id || null }, requestId(f));
