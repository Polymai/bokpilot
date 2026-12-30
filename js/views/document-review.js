function settlementProposal(x, r) {
  const validCurrency = /^[A-Z]{3}$/.test(r.currency);
  const display = (n) =>
    !Number.isFinite(n)
      ? 'Saknas'
      : validCurrency
        ? money(Math.round(n * 100), r.currency)
        : n + ' (valuta saknas)';
  const bank =
    r.currency === 'SEK' && r.netPayout > 0
      ? data('bank_rows').filter(
          (b) =>
            !b.dismissed &&
            b.allocated === 0 &&
            b.currency === 'SEK' &&
            b.amount === Math.round(r.netPayout * 100) &&
            Math.abs(Date.parse(b.day) - Date.parse(r.day)) <= 14 * 86400000,
        )
      : [];
  return panel(
    'AI-förslag · Försäljning och utbetalning',
    '<div class="bill-pairs">' +
      [
        ['Plattform', r.party],
        ['Period', r.period],
        ['Datum', r.day],
        ['Referens', r.reference],
        ['Försäljning inkl. moms', display(r.total)],
        ['Varav moms', display(r.tax)],
        ['Avgifter', display(r.fee)],
        ['Nettoutbetalning', display(r.netPayout)],
      ]
        .map(
          ([k, v], j) =>
            '<div' +
            (j === 7 ? ' class="bill-total"' : '') +
            '><span>' +
            k +
            '</span><b>' +
            esc(v || 'Saknas') +
            '</b></div>',
        )
        .join('') +
      '</div>' +
      [r.reason, r.evidence, r.warning]
        .filter(Boolean)
        .map((t) => '<p>' + esc(t) + '</p>')
        .join('') +
      '<p>Jämför nettot med banken. Kontrollera om försäljningen redan har registrerats, exempelvis via Stripe. Bokför bara de delar som saknas.</p>' +
      (bank.length
        ? '<p>Bankrader med samma belopp inom 14 dagar · ingen automatisk matchning</p>' +
          bank
            .slice(0, 3)
            .map((b) => row(esc(b.day), esc(b.reference), money(b.amount)))
            .join('')
        : '') +
      row(
        link('bank', 'Öppna bank'),
        book() ? btn('documentJournal', 'Granska i ny verifikation', x.id, 'primary') : '',
      ) +
      (book() ? btn('ordinaryDocument', 'Fel typ? Granska som vanligt underlag', x.id, 'quiet') : ''),
  );
}
actions.documentJournal = (id) => {
  const x = findRow('documents', id),
    r = suggestion(id) || {};
  if (!book() || x?.status !== 'pending') return;
  actions.journal('manual');
  const f = $('#modal [data-form=journal]');
  f.elements.document_id.value = id;
  f.elements.title.value = [r.kind === 'settlement' ? 'Avräkning' : 'Underlag', r.party, r.reference]
    .filter(Boolean)
    .join(' ');
  f.elements.day.value = r.day || x.day;
  if (r.kind === 'settlement') {
    const details = $('.bill-pairs', $('main'))?.cloneNode(true);
    if (details) f.prepend(details);
  }
};
actions.ordinaryDocument = (id) => {
  if (S.param === id) $('#app main .review-body').innerHTML = reviewBody(true);
};
views.review = () => '<div class="review-body">' + reviewBody(false) + '</div>';
function reviewBody(ordinary) {
  const x = findRow('documents', S.param);
  if (!x) return empty('Underlaget saknas.');
  const ai = suggestion(x.id),
    result = ordinary && ai?.kind === 'settlement' ? {} : ai || {},
    b = data('bills').find((z) => z.document_id === x.id),
    inflow = ['sales', 'in'].includes(x.category);
  if (x.status === 'approved' && !b)
    return panel(
      x.name,
      row(
        btn('original', 'Original', x.id),
        x.voucher_id ? link('accounting/' + x.voucher_id, 'Öppna verifikation') : '',
        link('documents', 'Till arkivet'),
      ),
    );
  if (!ordinary && !b && inflow && ai && selfBillingSummary(x, ai))
    return selfBillingView(x, ai);
  const kinds = inflow
    ? [
        ['incoming', 'Kundfordran'],
        ['sale', 'Betalt till bank'],
      ]
    : [
        ['receipt', 'Företagskonto'],
        ['supplier', 'Leverantörsskuld'],
        ['private', 'Privat utlägg'],
      ];
  const mismatch =
    result.kind &&
    !['settlement', 'unknown'].includes(result.kind) &&
    !kinds.some(([k]) => k === result.kind);
  const expected = { supplier: 'supplier', receipts: 'private', out: 'receipt' }[x.category];
  const conflict = expected && result.kind && !['unknown', expected].includes(result.kind);
  const selected = inflow ? result.kind : expected;
  const duplicate =
    result.party &&
    result.currency === 'SEK' &&
    data('bills').find(
      (b) =>
        b.day === result.day &&
        b.total === Math.round(result.total * 100) &&
        b.party.trim().toLowerCase() === result.party.trim().toLowerCase() &&
        b.document_id !== x.id,
    );
  const accounts = accountOptions().filter(([code]) => (inflow ? /^3/ : /^[14567]/).test(code));
  return (
    row(link('documents', 'Till arkivet', 'ArrowLeft'), badge(categories[archiveCategory(x, b)])) +
    grid(
      panel(x.name, S.links[x.id] ? media(x, S.links[x.id]) : btn('showFile', 'Visa original', x.id)),
      b
        ? panel(
            b.party,
            (b.kind === 'private'
              ? '<p>Privat utlägg · ' +
                esc(b.fx?.original?.payer) +
                ' · Kvar att ersätta ' +
                money(b.total - b.paid) +
                '</p>'
              : '') +
              `<p>${b.day} · ${money(b.total)} varav moms ${money(b.tax)}</p>` +
              (b.voucher_id ? link('accounting/' + b.voucher_id, 'Öppna verifikation') : '') +
              data('settlements')
                .filter((z) => z.bill_id === b.id)
                .map((z) => row(link('accounting/' + z.voucher_id, z.day), money(z.amount)))
                .join(''),
          )
        : !ordinary && result.kind === 'settlement'
          ? settlementProposal(x, result)
          : panel(
              ai && !ordinary
                ? 'AI-förslag · ' + (proposalTypes[result.kind] || categories[x.category])
                : 'Kontrollera uppgifterna',
              (!ai
                ? '<p>Du har inget sparat AI-förslag. Analysera underlaget med OpenAI eller granska manuellt.</p>'
                : '') +
                (ai && !ordinary
                  ? '<details class="run-done"><summary>Visa AI-bedömning</summary>' +
                    [result.reason, result.evidence, result.warning].filter(Boolean)
                      .map((t) => '<p>' + esc(t) + '</p>').join('') + '</details>'
                  : '') +
                (ai && !inflow && !ordinary?pastExpenseExample(result.party):'')+
                (duplicate
                  ? row(
                      badge('Möjlig dubblett'),
                      link('review/' + duplicate.document_id, 'Jämför tidigare underlag'),
                    )
                  : '') +
                (conflict
                  ? '<p class="problem">Du valde ' +
                    esc(categories[x.category]) +
                    '. AI föreslår ' +
                    esc(proposalTypes[result.kind]) +
                    '. Kontrollera vem som betalade och bekräfta ditt val.</p>'
                  : '') +
                (mismatch
                  ? '<p>Förslaget stämmer inte med vald typ av underlag. Kontrollera originalet och välj rätt kontering i en ny verifikation.</p>'
                  : '') +
                (book() && (mismatch || inflow)
                  ? btn('documentJournal', 'Granska försäljning och avgifter', x.id)
                  : '') +
                (book() && !mismatch
                  ? formBox(
                      'review',
                      select(
                        'kind',
                        inflow ? 'Betalning' : 'Hur betalades inköpet?',
                        [['', 'Välj betalning'], ...kinds],
                        selected,
                        'required data-change="paymentKind"',
                      ) +
                        '<div class="payer"' +
                        (selected === 'private' ? '' : ' hidden') +
                        '>' +
                        field(
                          'payer',
                          'Vem gjorde utlägget?',
                          '',
                          'text',
                          selected === 'private' ? 'required maxlength="100"' : 'disabled maxlength="100"',
                        ) +
                        '<p>Beloppet sparas som ett privat utlägg tills företaget har ersatt det.</p></div>' +
                        field('party', 'Motpart', externalParty(result.party)) +
                        field('reference', 'Referens', result.reference, 'text', '') +
                        grid(
                          field('day', 'Datum', result.day || (ai ? '' : x.day), 'date'),
                          field('due', 'Förfallodag', result.due || (['incoming', 'supplier'].includes(selected) ? '' : result.day || (ai ? '' : x.day)), 'date'),
                          amount('total', 'Totalt', result.total ?? ''),
                          amount('tax', 'Varav moms', result.tax ?? ''),
                          select(
                            'vat',
                            'Momssats',
                            [['', 'Välj momssats'], ...vatOptions],
                            ai ? result.vat : 25,
                          ),
                          field(
                            'currency',
                            'Valuta',
                            result.currency || (ai ? '' : 'SEK'),
                            'text',
                            'required pattern="[A-Z]{3}"',
                          ),
                        ) +
                        select(
                          'account',
                          'Konto',
                          [['', 'Välj konto'], ...accounts],
                          ai ? result.account : inflow ? '' : '5410',
                        ) + accountFinder(inflow?'3':'14567') +
                        '<label><input type="checkbox" required> Jag har kontrollerat betalning, belopp och kontering mot originalet</label>',
                      'Godkänn och registrera',
                      x.id,
                    )
                  : !book()
                    ? empty('En bokföringsbehörig behöver godkänna.')
                    : ''),
              write() && !ai ? btn('analyse', 'Analysera med AI', x.id, '', 'Sparkles') : '',
            ),
    )
  );
}
actions.showFile = async (id) => {
  S.links[id] = await signed(findRow('documents', id).path);
  render();
};
actions.analyse = async (id) => {
  await edge('analyse', { id }, 'doc:' + id);
  await reloadView();
};
changes.paymentKind = (el) => {
  const payer = el.form.elements.payer;
  payer.closest('.payer').hidden = payer.disabled = el.value !== 'private';
  payer.required = !payer.disabled;
  el.form.querySelector('input[type=checkbox]').checked = false;
};
forms.review = (p, f) => {
  if (!externalParty(p.party)) throw Error('Välj en annan motpart än det egna företaget.');
  if (p.kind === 'private' && !p.payer?.trim()) throw Error('Ange vem som gjorde utlägget.');
  if (['private', 'receipt', 'sale'].includes(p.kind)) p.due = p.day;
  return commit('review', { ...p, id: f.dataset.id, total: ore(p.total), tax: ore(p.tax) }, requestId(f));
};

function selfBillingView(doc, r) {
  const spec = doc.settlement_spec;
  const lines = spec?.lines || [];
  const box = panel(
    'Självfakturering',
    badge('Sparat · ej registrerat') +
      (spec ? '<p>Excel-specifikationen stämmer med sammanställningen. '+(lines.length>1
        ? 'Kontrollera fakturorna separat. De bokförs inte som en enda kundfordran.'
        : 'Du kan fortsätta till den manuella periodkörningen.')+'</p>'+
        table(['Köpare','Faktura','Totalt','Moms'],lines.map(l=>[esc(l.party),esc(l.reference),numberCell(l.total),numberCell(l.tax)]))
      : '<p>Sammanställningen kan visa avrundade belopp och ditt eget företag som utställare. Välj tillhörande specifikation så hämtar Bokpilot köpare, datum, moms och konto.</p>') +
      '<p>' + esc([r.reference, Number.isFinite(r.total) && r.currency === 'SEK'
        ? money(Math.round(r.total * 100)) : ''].filter(Boolean).join(' · ')) + '</p>' +
      (book() && !spec ? field('spec', 'Benifex-specifikation (.xlsx)', '', 'file',
        'accept=".xlsx" data-change="selfBilling"') +
        '<small>Excel-filen läses bara här och sparas inte. Behåll originalet. Ingen betalning registreras.</small>' +
        '<div id="spec-result" aria-live="polite"></div>' : book() && lines.length===1
        ? '<div id="spec-result" aria-live="polite"></div>' : '') +
      '<details class="run-done"><summary>Visa AI-bedömning</summary>' +
        [r.reason, r.evidence, r.warning].filter(Boolean).map(t => '<p>' + esc(t) + '</p>').join('') +
      '</details>' + row(link('in',salesLabel()), link('assistant/period','Till periodkörningen')) +
      (book() ? btn('ordinaryDocument','Registrera manuellt',doc.id,'quiet') : ''),
  );
  if (book() && lines.length === 1) queueMicrotask(() => {
    if (S.page==='review' && S.param===doc.id && $('#spec-result') && book())
      showSpecification(null,lines[0]).catch(e=>notify(explain(e),true));
  });
  return row(link('in', 'Till rapporterna', 'ArrowLeft'), badge('Försäljningsunderlag')) +
    grid(box, panel(doc.name, btn('original','Visa original',doc.id)));
}
changes.selfBilling = (input) => showSpecification(input.files[0]);
async function showSpecification(file, saved) {
  const target = $('#spec-result'), doc = findRow('documents', S.param), w = S.w;
  const picker = $('#app input[name=spec]')?.closest('label');
  if (picker) picker.hidden = false;
  target.replaceChildren();
  if (!book() || doc?.status !== 'pending' || (!file && !saved)) return;
  const p = saved ? {...saved,kind:'incoming',currency:'SEK'} : await readSelfBilling(file, suggestion(doc.id), company().org);
  if (!target.isConnected || w !== S.w) return;
  if (selfBillingDuplicate(p)) throw Error('En liknande faktura finns redan. Kontrollera reskontran.');
  const fields = [
    ['Köpare', p.party], ['Fakturanummer', p.reference], ['Fakturadatum', p.day], ['Förfallodag', p.due],
    ['Försäljning · konto ' + p.account, money(p.total - p.tax)],
    ['Moms · ' + p.vat + ' %', money(p.tax)], ['Kundfordran', money(p.total)],
  ];
  target.innerHTML = '<div class="stack"><strong>' + esc(file?.name || 'Fakturauppgifter') + '</strong><div class="bill-pairs">' +
    fields.map(([label, value]) => '<div><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>').join('') +
    '</div><p>' + (company().method === 'accrual'
      ? 'Vid godkännande bokförs försäljningen som en kundfordran.'
      : 'Vid godkännande sparas fakturan i väntan på betalning.') +
    ' Registrera bara om försäljningen inte redan finns.</p><button class="primary" type="button">Godkänn och registrera faktura</button></div>';
  if (picker) {
  picker.hidden = true;
  const change = document.createElement('button');
  change.type = 'button';
  change.textContent = 'Välj en annan specifikation';
  change.onclick = () => {
    picker.hidden = false;
    $('input', picker).value = '';
    target.replaceChildren();
    $('input', picker).focus();
  };
  $('.stack', target).append(change);
  notify('Specifikationen stämmer med sammanställningen.');
  }
  const button = $('button', target);
  button.onclick = () => dispatch(async () => {
    if (!book() || !button.isConnected || S.w !== w || S.param !== doc.id ||
        findRow('documents',doc.id)?.status !== 'pending' || selfBillingDuplicate(p))
      throw Error('Kontrollera att fakturan fortfarande är öppen och inte redan registrerad.');
    await commit('review', { ...p, id: doc.id }, requestId(button));
  }, [], 'review');
};
