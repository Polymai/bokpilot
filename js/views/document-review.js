views.review = () => {
  const x = findRow('documents', S.param);
  if (!x) return empty('Underlaget saknas.');
  const result = data('analyses').find((z) => z.document_id === x.id)?.result || {},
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
  return (
    row(link('documents', 'Till arkivet', 'ArrowLeft'), badge(categories[x.category])) +
    grid(
      panel(x.name, S.links[x.id] ? media(x, S.links[x.id]) : btn('showFile', 'Visa original', x.id)),
      b
        ? panel(
            b.party,
            `<p>${b.day} · ${money(b.total)} varav moms ${money(b.tax)}</p>` +
              (b.voucher_id ? link('accounting/' + b.voucher_id, 'Öppna verifikation') : '') +
              data('settlements')
                .filter((z) => z.bill_id === b.id)
                .map((z) => row(link('accounting/' + z.voucher_id, z.day), money(z.amount)))
                .join(''),
          )
        : panel(
            'Kontrollera uppgifterna',
            `${result.evidence ? '<p>' + esc(result.evidence) + '</p>' : ''}<p>${esc(result.warning || 'Jämför samtliga fält med originalet före godkännande.')}</p>` +
              (book()
                ? formBox(
                    'review',
                    select(
                      'kind',
                      'Betalning',
                      inflow
                        ? [
                            ['incoming', 'Kundfordran'],
                            ['sale', 'Betalt till bank'],
                          ]
                        : [
                            ['receipt', 'Företagskonto'],
                            ['supplier', 'Leverantörsskuld'],
                            ['private', 'Privat utlägg'],
                          ],
                      {
                        in: 'incoming',
                        sales: 'sale',
                        out: 'receipt',
                        supplier: 'supplier',
                        receipts: 'private',
                      }[x.category],
                    ) +
                      field('party', 'Motpart', result.party) +
                      field('reference', 'Referens', result.reference, 'text', '') +
                      grid(
                        field('day', 'Datum', result.day || x.day, 'date'),
                        field('due', 'Förfallodag', result.due || result.day || x.day, 'date'),
                        amount('total', 'Totalt', result.total ?? ''),
                        amount('tax', 'Varav moms', result.tax ?? ''),
                        select('vat', 'Momssats', vatOptions, result.vat),
                        field(
                          'currency',
                          'Valuta',
                          result.currency || 'SEK',
                          'text',
                          'required pattern="[A-Z]{3}"',
                        ),
                      ) +
                      select(
                        'account',
                        'Konto',
                        accountOptions(),
                        result.account || (inflow ? '3001' : '5410'),
                      ) +
                      '<label><input type="checkbox" required> Jag har granskat belopp och kontering</label>',
                    'Godkänn och registrera',
                    x.id,
                  )
                : empty('En bokföringsbehörig behöver godkänna.')),
            write() ? btn('analyse', 'Tolka med AI', x.id, '', 'Sparkles') : '',
          ),
    )
  );
};
actions.showFile = async (id) => {
  S.links[id] = await signed(findRow('documents', id).path);
  render();
};
actions.analyse = async (id) => {
  await edge('analyse', { id }, 'doc:' + id);
  await reloadView();
};
forms.review = (p, f) =>
  commit('review', { ...p, id: f.dataset.id, total: ore(p.total), tax: ore(p.tax) }, requestId(f));
