const navSections = [
  [
    ['dashboard', 'Översikt', 'LayoutDashboard'],
    ['assistant', 'AI-ekonom', 'Sparkles'],
    ['tasks', 'Att göra', 'CircleCheck'],
  ],
  [
    ['sales', 'Försäljning', 'ArrowDownLeft', [
      ['invoices', 'Fakturor & offerter'],
      ['in', 'Försäljningsunderlag'],
      ['stripe', 'Stripe'],
    ]],
    ['customers', 'Kunder & artiklar', 'Contact', [
      ['registers/customer', 'Kunder'],
      ['registers/product', 'Artiklar'],
    ]],
    ['purchases', 'Inköp & utlägg', 'ArrowUpRight', [
      ['out', 'Kvitton & fakturor'],
      ['registers/supplier', 'Leverantörer'],
    ]],
    ['bank', 'Bank', 'Landmark'],
    ['payroll', 'Personal', 'Users'],
  ],
  [
    ['tax', 'Moms & skatt', 'ReceiptText', [
      ['reports/vat', 'Momsrapport'],
      ['reports/tax', 'Skattekonto'],
    ]],
    ['reports', 'Rapporter', 'ChartNoAxesCombined', [
      ['reports/result', 'Resultat'],
      ['reports/balance', 'Balans'],
      ['planning', 'Budget & prognos'],
    ]],
    ['closing', 'Bokslut', 'ClipboardCheck'],
    ['historyYears', 'Tidigare år', 'CalendarDays', historyLinks],
  ],
  [
    ['admin', 'Admin', 'Settings', adminLinks],
    ['advanced', 'Avancerat', 'BookOpen', [
      ['accounting', 'Bokförda händelser'],
      ['documents', 'Alla underlag'],
      ['reports/ledger', 'Bokföring per konto'],
      ['accounts', 'Bokföringskonton'],
      ['periods', 'År och månader'],
      ['exchange', 'Import och export'],
    ]],
  ],
];
function historyLinks() {
  const links=historyYears().map(s=>['yearEnd/'+s.year,s.range]);
  if(links.length && book() && !openingLock())links.push(['exchange/start','Importera tidigare år','Upload']);
  return links;
}
function currentNavPath() {
  if (S.page === 'yearEnd') return 'yearEnd/' + S.param;
  if (S.page === 'settings') return settingsPath();
  if (S.page === 'editor') return 'invoices';
  if (S.page === 'review') {
    const category = findRow('documents', S.param)?.category;
    if (['in', 'sales'].includes(category)) return 'in';
    if (['out', 'supplier', 'receipts'].includes(category)) return 'out';
    return 'documents';
  }
  if (S.page === 'registers') return 'registers/' + (Object.hasOwn(contactTypes, S.param) ? S.param : 'customer');
  if (S.page === 'reports') return 'reports/' + reportType();
  return S.page;
}
function advancedHint(path){
  if(S.param && S.page!=='reports')return '';
  const hints={
    accounting:'Öppna en händelse för att se hur den bokfördes och vilka underlag som hör till.',
    documents:'Här hittar du uppladdade kvitton, fakturor och andra dokument.',
    'reports/ledger':'Alla bokföringsrader visas i datumordning. Välj ett konto för att följa just det kontot.',
    accounts:'Sök i kontoplanen för att se vilket konto som används för en viss typ av köp eller försäljning.',
    periods:'Se vilka månader som är öppna eller låsta. En låst månad kan inte öppnas igen.',
    exchange:'Läs in bokföring från en SIE-fil eller ladda ner bokföringen för vald period.'
  };
  return Object.hasOwn(hints,path)?'<small>'+hints[path]+'</small>':'';
}
function navigation() {
  const active = currentNavPath();
  const count = S.page==='yearEnd'?0:taskCount();
  let title = '';
  const item = ([path, label, glyph, children]) => {
    if (path === 'payroll' && !payroll()) return '';
    if(path==='in')label=salesLabel();
    if(path!==active && ((path==='stripe' && !showStripe()) || (path==='invoices' && !showInvoices())))return '';
    const text = (glyph ? icon(glyph) : '') + esc(label);
    if (children) {
      if(typeof children==='function') children=children();
      if(!children.length)return '';
      const current = children.some(([id]) => id === active);
      return '<details name="menu-section"' + (current ? ' open class="current"' : '') + '><summary>' +
        text + icon('ChevronRight') + '</summary>' + children.map(item).join('') + '</details>';
    }
    if (path === active) title = label;
    const counter = path === 'tasks' && count
      ? '<span class="task-count" title="Öppna kontrollposter och övriga uppgifter">' + count + '</span>' : '';
    return '<a href="#' + path + '"' + (path === active ? ' class="active" aria-current="page"' : '') + '>' +
      text + counter + '</a>';
  };
  const html = navSections.map(section => section.map(item).join('')).join('<hr>');
  return { html, hint: advancedHint(active), title: S.page==='yearEnd'?'Tidigare år':S.page==='exchange' && S.param==='start' ? 'Importera SIE-fil' : ({ editor: 'Fakturabyggare', review: 'Granska underlag', out: 'Inköp & utlägg',
    payroll: 'Personal & löner' })[S.page] || title };
}
function yearPicker(){
  const years=data('years').filter(y=>y.workspace_id===S.w && !y.closed).map(y=>y.year).sort((a,b)=>b-a);
  const viewing=S.page==='yearEnd';
  const past=viewing && historyYears().find(s=>String(s.year)===S.param);
  const label=viewing?'<option value="" disabled selected>'+esc(past?.range || 'Tidigare år')+'</option>':'';
  return '<select aria-label="Räkenskapsår" data-change="year" class="'+(viewing?'past-year':'')+'">'+
    label+options(years,viewing?'':S.year)+'</select>'+
    (viewing?'':'<select aria-label="Period" data-change="month">'+options([['','Hela året'],...months.map((m,i)=>[String(i+1).padStart(2,'0'),m])],S.month)+'</select>');
}
function shell() {
  const { html, hint, title } = navigation();
  return `<div class="app-shell"><div class="backdrop" data-do="menu"></div><aside id="drawer"><div class="row spread">${wordmark}${btn('menu', 'Stäng', '', 'mobile quiet', 'X')}</div>
 ${select(
   'workspace',
   'Företag',
   S.companies.map((x) => [x.id, x.name]),
   S.w,
   'data-change="company"',
 )}
 <nav aria-label="Huvudmeny">${html}</nav>
 ${btn('logout', 'Logga ut', '', 'quiet', 'LogOut')}</aside>
 <div class="workspace"><header><button type="button" class="mobile" data-do="menu" aria-label="Meny" aria-expanded="false" aria-controls="drawer">${icon('Menu')}</button>
 <strong>${esc(company().name)}</strong>
 ${yearPicker()}
 </header><main class="content"><div class="row spread">${hint?'<div><h1>'+title+'</h1>'+hint+'</div>':'<h1>'+title+'</h1>'}${S.page === 'dashboard' && write() && S.param!=='setup' ? row(link('out', 'Kvitto eller utlägg', 'Upload', 'button'), link('in', salesLabel(), 'ArrowDownLeft', 'button'), usesPayment('invoice') ? link('editor', 'Ny faktura', 'Plus', 'button primary') : '') : ''}</div>${views[S.page]()}</main></div>${chatMount()}</div>`;
}
actions.menu = () => {
  let el = $('.app-shell');
  if (!el) return;
  let open = el.classList.toggle('expanded');
  $('[aria-controls=drawer]').setAttribute('aria-expanded', open);
  (open ? ($('#drawer a.active') || $('#drawer button')) : $('[aria-controls=drawer]')).focus();
};
// Bring the opened choices into view on short screens without scrolling the page.
document.addEventListener('toggle',event=>{
  const group=event.target;
  if(!group.open || !group.matches('#drawer details[name=menu-section]'))return;
  const drawer=group.closest('aside');
  const bounds=group.getBoundingClientRect(),viewport=drawer.getBoundingClientRect();
  const shift=Math.min(bounds.bottom-viewport.bottom+12,bounds.top-viewport.top-12);
  if(shift>0)drawer.scrollTop+=shift;
},true);
function closeMenu() {
  if ($('.expanded')) actions.menu();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenu();
});
window.addEventListener('resize', () => {
  if (innerWidth > 900) closeMenu();
});
changes.company = async (el) => {
  await selectCompany(el.value);
  go('dashboard');
};
changes.year = async (el) => {
  if(!data('years').some(y=>y.workspace_id===S.w && !y.closed && y.year===+el.value))return render();
  const fromHistory=S.page==='yearEnd';
  S.year = +el.value;
  S.openingView = null;
  S.sie = null;
  await loadReport();
  if(fromHistory && S.page==='yearEnd')go('dashboard');
  else render();
};
changes.month = async (el) => {
  S.month = el.value;
  await loadReport();
  render();
};
actions.logout = logout;
