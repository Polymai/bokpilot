views.exchange = () =>

  (S.param==='report'?sieReportPanel():'')+
  (S.param==='start'?link('dashboard','Till översikten','ArrowLeft'):panel(
    'Exportera ' + period().join(' – '),
    book()
      ? row(
          ...['PDF', 'Excel', 'CSV', 'SIE', 'ZIP'].map((format) =>
            btn('archive', format, format, '', 'Download'),
          ),
        ) +
          '<small>SIE gäller hela året. ZIP innehåller även originalfiler.</small>'
      : empty('Export kräver bokföringsbehörighet.'),
  )) +
  (book()
    ? panel(
        'Importera bokföring',
        formBox(
          'sie',
          field('file', 'SIE-fil från din redovisningsbyrå eller ditt bokföringsprogram', '', 'file', 'accept=".se,.si,.sie,.se1,.se2,.se3,.se4" required')+
          '<small><strong>Fil för '+(S.year-1)+'</strong> · Ta med saldon till '+S.year+'. Du kan också spara tidigare händelser för att läsa dem senare.</small>'+
          '<small><strong>Fil för '+S.year+'</strong> · Ta med årets bokförda händelser.</small>',
          'Kontrollera fil',
        ),
      )
    : '') +
  (S.sie && S.sie.w===S.w && S.sie.year===S.year
    ? panel(
        'Granska SIE',
        empty([S.sie.opening.length+' startsaldon',S.sie.vouchers.length+' verifikationer',
          Object.keys(S.sie.chart).length+' konton från filen',Object.keys(S.sie.additions).length+' nya aktiva konton',
          ...S.sie.warnings].join(' · ')) +
          (S.sie.warnings.length?'<strong>Importen är stoppad. Inget har sparats.</strong>':
            '<small>AI-ekonomen får bara antal och kategorier för att prioritera uppföljningen.</small>')+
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
forms.sie = async (p) => checkSieFile(async()=>{
  const {w,year,page}=S, signal=S.busy.signal;
  const current=()=>S.w===w && S.year===year && S.page===page && !signal.aborted;
  if(S.sie){S.sie=null;render();}
  const text=await readSieSource(p.file);
  if(!current() || previousSie(text))return;
  const ids=[...text.matchAll(/^[ \t]*#ORGNR[ \t]+"?(\d{6}-?\d{4})"?(?=\s|$)/gm)];
  if(ids.length!==1 || ids[0][1].replace('-','')!==company().org.replace('-',''))throw Error('Kontrollera organisationsnumret i SIE-filen.');
  const control=sieControl(text,'FULL');
  const file=await base64(p.file);
  if(!current())return;
  const result=await edge('sie',{file,year});
  if(!current())return;
  const chart=Object.fromEntries(sieSourceAccounts(text));
  const additions={};
  result.warnings=result.warnings.filter(warning=>{
    const code=/^Konto saknas ([1-8]\d{3})$/.exec(warning)?.[1];
    if(!code)return true;
    const label=chart[code]||(bas2026[code]?.length===1 && bas2026[code][0]);
    if(!label)return true;
    additions[code]=label;
    return false;
  });
  S.sie={...result,w,year,chart,additions,control};
  render();
});
actions.importSie = async (_, el) => {
  if (!S.sie || S.sie.w!==S.w || S.sie.year!==S.year)throw Error('Kontrollera filen igen.');
  const {w,...payload}=S.sie;
  if(payload.warnings.length)throw Error('Kontrollera varningarna innan du importerar.');
  const result=await finance('sie',payload,requestId(el));
  await finishSieReview(result,w,payload.year,'exchange/report');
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
