const contactTypes = { customer: 'Kunder', supplier: 'Leverantörer', product: 'Artiklar' };
function tabs(base, items, selected) {
  return (
    '<div class="tabs">' +
    Object.entries(items)
      .map(([k, t]) => link(base + '/' + k, t, '', selected === k ? 'active' : ''))
      .join('') +
    '</div>'
  );
}
views.registers = () => {
  const kind = Object.hasOwn(contactTypes, S.param) ? S.param : 'customer',
    prod = kind === 'product',
    rows = data(prod ? 'products' : 'contacts').filter((x) => prod || x.kind === kind);
  const singular = {customer:'kund',supplier:'leverantör',product:'artikel'};
  return (
    panel(
      rows.length+' '+(rows.length===1?singular[kind]:contactTypes[kind].toLowerCase()),
      table(
        ['Namn', prod ? 'Pris' : 'E-post', prod ? 'Moms' : 'Villkor', 'Status', ''],
        rows.map((x) => [
          esc(x.name),
          prod ? numberCell(x.price) : esc(x.email),
          prod ? x.vat + ' %' : x.terms + ' dagar',
          badge(x.archived ? 'Arkiverad' : 'Aktiv'),
          write() ? btn('record', 'Redigera', kind + '/' + x.id, 'quiet', 'Pencil') : '',
        ]),
        'Registret är tomt.',
      ),
      write() ? btn('record', 'Lägg till', kind, 'primary', 'Plus') : '',
    )
  );
};
actions.record = (token) => {
  let [kind, id] = token.split('/'),
    prod = kind === 'product',
    x = findRow(prod ? 'products' : 'contacts', id) || {};
  dialog(
    contactTypes[kind],
    formBox(
      'record',
      field('name', 'Namn', x.name) +
        (prod
          ? grid(
              amount('price', 'Enhetspris exkl. moms', (x.price || 0) / 100),
              field('unit', 'Enhet', x.unit || 'st'),
              select('vat', 'Moms', vatOptions, x.vat),
            )
          : field('email', 'E-post', x.email, 'email', '') +
            field('address', 'Postadress', x.address) +
            grid(
              field('org', 'Organisationsnummer', x.org, 'text', ''),
              field('terms', 'Betalningsvillkor i dagar', x.terms ?? 30, 'number', 'required min="0"'),
            )) +
        select(
          'archived',
          'Status',
          [
            ['false', 'Aktiv'],
            ['true', 'Arkiverad'],
          ],
          x.archived,
        ),
      'Spara',
      token,
    ),
  );
};
forms.record = async (p, f) => {
  let [kind, id] = f.dataset.id.split('/');
  p.archived = p.archived === 'true';
  if (kind === 'product') {
    p.price = ore(p.price);
    p.vat = +p.vat;
  } else {
    p.kind = kind;
    p.terms = +p.terms;
  }
  await saveRow(kind === 'product' ? 'products' : 'contacts', p, id);
  await reloadView();
};
async function reloadView() {
  await refresh();
  $('#modal').close();
  render();
  notify('Sparat');
}
