function chart() {
  const lines = ledger(),
    values = months
      .map((name, i) => {
        let rows = lines.filter((x) => +x.day.slice(5, 7) === i + 1);
        return {
          name,
          i,
          income: -total(
            rows.filter((x) => /^3/.test(x.account)),
            (x) => x.amount,
          ),
          cost: total(
            rows.filter((x) => /^[4-7]/.test(x.account)),
            (x) => x.amount,
          ),
        };
      })
      .filter((x) => !S.month || x.i + 1 === +S.month);
  if (!lines.length) return empty('Diagrammet visas efter första bokningen.');
  const max = Math.max(1, ...values.flatMap((x) => [Math.abs(x.income), Math.abs(x.cost)]));
  return `<div class="chart">${values.map((x) => `<button type="button" data-do="chart" data-id="${x.i}" aria-label="${x.name}, omsättning ${money(x.income)}, kostnad ${money(x.cost)}" title="${money(x.income)} / ${money(x.cost)}"><span><i style="height:${(100 * Math.abs(x.income)) / max}%"></i><i style="height:${(100 * Math.abs(x.cost)) / max}%"></i></span>${x.name.slice(0, 3)}</button>`).join('')}</div><div class="legend">Omsättning　 <b>Kostnader</b> · Klicka för huvudbok</div>`;
}
actions.chart = async (i) => {
  S.month = String(+i + 1).padStart(2, '0');
  await loadReport();
  go('reports/ledger');
};
