views.assistant = () => {
  if (!write())
    return panel(
      'Kontroller',
      controls()
        .map(([path, label, name]) => row(link(path, label), esc(name)))
        .join('') || empty('Inga öppna kontroller för perioden.'),
    );
  let answers = data('analyses')
    .filter((x) => !x.document_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    panel(
      'Vad vill du ha hjälp med?',
      formBox(
        'assistant',
        '<label>Din fråga<textarea name="question" required maxlength="2500" placeholder="Skapa en faktura till Andersson AB för 40 timmars arbete à 1 200 kronor plus moms."></textarea></label>',
        'Fråga AI-ekonomen',
      ) +
        row(
          ...[
            'Hur mycket moms ska jag betala?',
            'Kontrollera vad som saknas i december månads bokföring.',
            'Importera och stäm av alla Stripe-transaktioner.',
          ].map((x) => btn('example', x, x, 'quiet')),
        ),
    ) +
    answers
      .map(({ result: r, created_at, id }, i) =>
        panel(
          created_at.slice(0, 10),
          `<p>${esc(r.answer)}</p><p>${esc(r.warning)}</p>` +
            (r.intent === 'invoice'
              ? `<h3>${esc(r.party)} · ${esc(r.qty)} × ${money(ore(r.price))} exkl. moms</h3>` +
                (write() && !i ? btn('aiDraft', 'Granska utkast', id, 'primary') : '')
              : r.intent === 'stripe'
                ? link('stripe', 'Granska importperiod')
                : r.intent === 'vat'
                  ? btn('answerVat', 'Momsrapport · ' + money(r.vat_total), id)
                  : link('reports', 'Öppna rapporter')) +
            (r.controls || []).map(([path, label, name]) => row(link(path, label), esc(name))).join(''),
        ),
      )
      .join('')
  );
};
actions.answerVat = async (id) => {
  let { start_day, end_day } = findRow('analyses', id).result;
  S.year = +start_day.slice(0, 4);
  S.month = start_day.slice(5, 7) === end_day.slice(5, 7) ? start_day.slice(5, 7) : '';
  await loadReport();
  go('reports/vat');
};
actions.example = (q) => {
  $('textarea').value = q;
  $('textarea').focus();
  delete $('textarea').form.dataset.key;
};
forms.assistant = async (p, f) => {
  await edge('assistant', { ...p, period: period() }, requestId(f));
  await reloadView();
};
actions.aiDraft = (id) => {
  let r = findRow('analyses', id).result,
    c = data('contacts').find((x) => x.kind === 'customer' && x.name.toLowerCase() === r.party.toLowerCase());
  let line = lineTotal({
    name: r.description,
    qty: r.qty,
    unit: r.unit,
    price: ore(r.price),
    discount: 0,
    vat: r.vat,
  });
  openEditor({ customer: c, customer_id: c?.id, lines: [line], total: line.net + line.tax });
};
