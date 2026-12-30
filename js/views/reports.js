const reportTypes = {
  result: 'Resultat',
  balance: 'Balans',
  ledger: 'Bokföring per konto',
  vat: 'Moms',
  tax: 'Skattekonto',
};
// The old journal link uses the same chronological list and account filter.
function reportType(){
  if(S.param==='journal')return 'ledger';
  return Object.hasOwn(reportTypes,S.param)?S.param:'result';
}
views.reports = () => {
  let [type, account] = [reportType(), location.hash.split('/')[2]],
    list = S.report.filter((r) =>
      (({ result: /^[3-8]/, balance: /^[12]/, vat: /^26[1-4]/, tax: /^1630$/ })[type] || /.*/).test(
        r.account,
      ),
    );
  const vatRows = ['05', '10', '11', '12', '42', '48']
    .map((code) => [code, S.report.filter((r) => r.vat === code)])
    .filter(([, rs]) => rs.length);
  let details = type === 'ledger',
    lines = ledger().filter((e) => !account || e.account === account);
  return (
    tabs('reports', reportTypes, type) +
    (type==='balance'?openingReportNote():'') +
    panel(
      details ? 'Bokföringsrader under perioden' : reportTypes[type],
      row(
        badge(period().join(' – ')),
        btn('print', 'Skriv ut', '', 'quiet', 'Printer'),
        link('exchange', 'Exportera'),
      ) +
        (type === 'vat'
          ? table(
              ['Momsruta', 'Konton', 'Underlag eller moms'],
              vatRows.map(([code, rs]) => [
                code,
                rs.map((r) => link('reports/ledger/' + r.account, r.account)).join(' · '),
                numberCell(total(rs, (r) => r.movement) * (code === '48' ? 1 : -1)),
              ]),
            )
          : '') +
        (details
          ? select('acc', 'Konto', [['', 'Alla'], ...accountOptions()], account, 'data-change="ledger"') +
            table(
              ['Datum', 'Nr', 'Konto', 'Beskrivning', 'Debet', 'Kredit'],
              lines.map((e) => [
                e.day,
                link('accounting/' + e.voucher_id, e.series + e.number),
                e.account,
                esc(e.title),
                numberCell(Math.max(0, e.amount)),
                numberCell(Math.max(0, -e.amount)),
              ]),
            )
          : table(
              ['Konto', 'Namn', 'Kod', 'Ingående', 'Förändring', 'Utgående'],
              list.map((r) => [
                link('reports/ledger/' + r.account, r.account),
                esc(r.name),
                esc(r.vat),
                ...['opening', 'movement', 'ending'].map((k) => numberCell(r[k])),
              ]),
            )) +
        (type === 'result'
          ? '<h3>Resultat ' + money(resultTotals().profit) + '</h3>'
          : type === 'vat'
            ? '<h3>Utgående minus ingående moms ' + money(resultTotals().vat) + '</h3>'
            : ''),
    )
  );
};
changes.ledger = (el) => go('reports/ledger/' + el.value);
