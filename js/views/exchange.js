views.exchange = () =>

  panel(
    'Exportera ' + period().join(' – '),
    book()
      ? row(
          ...['PDF', 'Excel', 'CSV', 'SIE', 'ZIP'].map((format) =>
            btn('archive', format, format, '', 'Download'),
          ),
        ) +
          '<small>SIE gäller hela året. ZIP innehåller även originalfiler.</small>'
      : empty('Export kräver bokföringsbehörighet.'),
  ) +
  (book()
    ? panel(
        'Importera bokföring · SIE 4',
        formBox(
          'sie',
          field('file', 'Bokföringsfil', '', 'file', 'accept=".se,.si,.sie" required'),
          'Kontrollera fil',
        ) + link('settings/years','Importera enbart ingående balanser','ArrowRight'),
      )
    : '') +
  (S.sie
    ? panel(
        'Granska SIE',
        empty('Ingående saldon ' + S.sie.opening.length + ' · ' + S.sie.warnings.join(' ')) +
          table(
            ['Nr', 'Datum', 'Text', 'Debet'],
            S.sie.vouchers.map((x) => [
              esc(x.ref),
              x.day,
              esc(x.title),
              numberCell(total(x.lines, (l) => Math.max(0, l.amount))),
            ]),
          ),
        S.sie.warnings.length ? '' : btn('importSie', 'Godkänn import', '', 'primary'),
      )
    : '');
forms.sie = async (p) => {
  if (p.file.size > 6000000) throw Error('Filen är för stor.');
  S.sie = await edge('sie', { file: await base64(p.file), year: S.year });
  render();
};
actions.importSie = async (_, el) => {
  await finance('sie', S.sie, requestId(el));
  S.sie = null;
  await reloadView();
};
actions.archive = async (format, el) => {
  let r = await edge('export', { period: period(), format }, requestId(el));
  delete el.dataset.key;
  dialog(
    'Export klar',
    empty(r.message) +
      row(
        ...r.urls.map(
          (url, i) =>
            `<a class="button primary" href="${esc(url)}" target="_blank" rel="noopener">Hämta ${format} ${r.urls.length > 1 ? (i ? 'del ' + i : 'huvudfil') : ''}</a>`,
        ),
      ),
  );
};
