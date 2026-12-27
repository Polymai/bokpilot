const navItems = [
  ['dashboard', 'Översikt', 'LayoutDashboard'],
  ['assistant', 'AI-ekonom', 'Sparkles'],
  ['invoices', 'Fakturering', 'ReceiptText'],
  ['registers', 'Register', 'Users'],
  ['in', 'Pengar in', 'ArrowDownLeft'],
  ['out', 'Pengar ut', 'ArrowUpRight'],
  ['bank', 'Bank', 'Landmark'],
  ['stripe', 'Stripe', 'CreditCard'],
  ['accounting', 'Bokföring', 'BookOpen'],
  ['periods', 'Perioder', 'CalendarDays'],
  ['reports', 'Rapporter', 'ChartNoAxesCombined'],
  ['planning', 'Budget & prognos', 'Telescope'],
  ['closing', 'Bokslut', 'ClipboardCheck'],
  ['payroll', 'Löner', 'Banknote'],
  ['documents', 'Dokumentarkiv', 'FolderOpen'],
  ['exchange', 'Import & export', 'ArrowLeftRight'],
  ['settings', 'Inställningar', 'Settings'],
];
function shell() {
  const title =
    navItems.find((x) => x[0] === S.page)?.[1] ||
    { editor: 'Fakturabyggare', review: 'Granska underlag' }[S.page];
  return `<div class="app-shell"><div class="backdrop" data-do="menu"></div><aside id="drawer"><div class="row spread">${wordmark}${btn('menu', 'Stäng', '', 'mobile quiet', 'X')}</div>
 ${select(
   'workspace',
   'Företag',
   S.companies.map((x) => [x.id, x.name]),
   S.w,
   'data-change="company"',
 )}
 <nav aria-label="Huvudmeny">${navItems.map(([id, text, ic], i) => (id === 'payroll' && !payroll() ? '' : (i === 2 || i === 8 || i === 14 ? '<hr>' : '') + link(id, text, ic, S.page === id || (S.page === 'editor' && id === 'invoices') ? 'active' : ''))).join('')}</nav>
 ${btn('logout', 'Logga ut', '', 'quiet', 'LogOut')}</aside>
 <div class="workspace"><header><button type="button" class="mobile" data-do="menu" aria-label="Meny" aria-expanded="false" aria-controls="drawer">${icon('Menu')}</button>
 <strong>${esc(company().name)}</strong>
 <select aria-label="Räkenskapsår" data-change="year">${options(
   data('years')
     .map((y) => y.year)
     .sort(),
   S.year,
 )}</select>
 <select aria-label="Period" data-change="month">${options([['', 'Hela året'], ...months.map((m, i) => [String(i + 1).padStart(2, '0'), m])], S.month)}</select>
 </header><main class="content"><div class="row spread"><h1>${title}</h1>${S.page === 'dashboard' && write() ? row(link('out', 'Kvitto eller utlägg', 'Upload', 'button'), link('in', 'Registrera försäljning', 'ArrowDownLeft', 'button'), link('editor', 'Ny faktura', 'Plus', 'button primary')) : ''}</div>${views[S.page]()}</main></div></div>`;
}
actions.menu = () => {
  let el = $('.app-shell');
  if (!el) return;
  let open = el.classList.toggle('expanded');
  $('[aria-controls=drawer]').setAttribute('aria-expanded', open);
  (open ? $('#drawer button') : $('[aria-controls=drawer]')).focus();
};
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
  S.year = +el.value;
  await loadReport();
  render();
};
changes.month = async (el) => {
  S.month = el.value;
  await loadReport();
  render();
};
actions.logout = logout;
