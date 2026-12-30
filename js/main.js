function render() {
  let app = $('#app');
  route();
  try {
    app.innerHTML = !db
      ? panel('Anslutning saknas', empty('Kontrollera appens konfiguration.'))
      : !S.session || S.recovery
        ? authView()
        : !S.w || !member()
          ? onboarding()
          : shell();
    paintChat();
    document.title = $('.invoice-actions')?.dataset.printTitle || 'Bokpilot · ' + ($('h1')?.textContent || 'Bokföring');
  } catch (e) {
    app.innerHTML = panel(
      'Vyn kunde inte visas',
      row(link('dashboard', 'Översikt'), btn('reload', 'Försök igen')),
    );
    throw e;
  }
}
actions.reload = () => location.reload();
async function bootstrap(session, force = false) {
  const sameUser = session?.user.id && session.user.id === S.session?.user.id;
  S.session = session;
  if (!session) {
    clearWorkspace();
    S.companies = [];
    return render();
  }
  if (S.recovery) return render();
  if (sameUser && !force) {
    if (S.w && member() && !S.busy) {
      const w = S.w;
      await refresh();
      if (w === S.w && !$('#modal').open && S.page === 'dashboard') render();
    }
    return;
  }
  clearWorkspace();
  S.companies = [];
  $('#app').innerHTML = '<div class="spinner"></div>';
  const signal = S.controller.signal;
  try {
    const ready = await syncProfile(session.user);
    if (signal.aborted) return;
    S.profile = ready;
    if (!ready) return render();
    let companies = await loadCompanies();
    if (signal.aborted) return;
    S.companies = companies;
    const q = new URLSearchParams(location.search);
    let id = q.get('company');
    if (!id)
      try {
        id = sessionStorage.getItem(companyPreference());
      } catch {}
    await selectCompany(companies.find((x) => x.id === id)?.id || companies[0]?.id);
    if (S.w && admin() && (q.has('session_id') || (q.has('code') && q.has('state')))) {
      await run(async () => {
        await edge(q.has('state') ? 'connect-callback' : 'reconcile-checkout', {
          session_id: q.get('session_id'),
          code: q.get('code'),
          state: q.get('state'),
        });
        history.replaceState(null, '', location.pathname + paymentReturnPath(q.has('state')));
        await refresh();
        render();
        notify('Status uppdaterad');
      });
    }
  } catch (e) {
    if (signal.aborted) return;
    $('#app').innerHTML = panel(
      'Kunde inte öppna Bokpilot',
      empty(explain(e)) + row(btn('reload', 'Försök igen'), btn('logout', 'Logga ut')),
    );
  }
}
const waiting = {
  auth: 'Kontrollerar konto…',
  assistant: 'Granskar ekonomin…',
  runPeriod: 'Konterar och stämmer av perioden…',
  analyse: 'Tolkar underlaget…',
  openingPdf: 'Läser årsredovisningen…',
  openingSie: 'Läser ingående balanser…',
  bankFile: 'Läser kontoutdraget…',
  approveImport: 'Importerar bankrader…',
  sie: 'Kontrollerar SIE-filen…',
  importSie: 'Sparar och kontrollerar bokföringen…',
  pastFile: 'Kontrollerar tidigare bokföring…',
  savePast: 'Sparar tidigare händelser…',
  previousSie: 'Sparar och kontrollerar startsaldona…',
  reviewSie: 'AI-ekonomen granskar importen…',
  openingSaved: 'Föreslår konton…',
  importStripe: 'Hämtar transaktioner…',
  checkout: 'Öppnar betalning…',
  portal: 'Öppnar abonnemang…',
  archive: 'Samlar dokument…',
  upload: 'Laddar upp…',
  mailSettings: 'Kontrollerar e-postinställningar…',
  email: 'Öppnar mejl…',
  sendInvoice: 'Skickar mejlet…',
};
const importActions = new Set(['openingPdf','openingSaved','openingSie','bankFile','approveImport',
  'sie','importSie','previousSie','pastFile','savePast','reviewSie','upload','analyse','importStripe','runPeriod']);
function dispatch(fn, args, name) {
  if (!fn) return;
  const count = name === 'upload' ? args[1].elements.files.files.length + args[1].elements.camera.files.length : 0;
  run(() => fn(...args), waiting[name] || 'Arbetar…', name==='runPeriod' ? 180000 : count ? 90000 * (1 + count) : undefined,
    importActions.has(name));
}
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  dispatch(forms[f.dataset.form], [Object.fromEntries(new FormData(f)), f, e.submitter], f.dataset.form);
});
document.addEventListener('click', (e) => {
  if (e.target.closest('nav a')) closeMenu();
  const el = e.target.closest('[data-do]');
  if (!el) return;
  const a = el.dataset.do;
  if (a === 'abort') return actions.abort();
  dispatch(actions[a], [el.dataset.id, el], a);
});
document.addEventListener('reset', e => {
  queueMicrotask(() => e.target.querySelectorAll('.file-trigger input').forEach(showFileName));
});
document.addEventListener('change', (e) => {
  if (e.target.type === 'file') showFileName(e.target);
  let a = e.target.dataset.change;
  if (a) dispatch(changes[a], [e.target], a);
});
document.addEventListener('input', (e) => {
  if (e.target.form) delete e.target.form.dataset.key;
  const key = e.target.dataset.input || e.target.form?.dataset.form;
  try {
    inputs[key]?.(e.target);
  } catch {}
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
if (db) {
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') S.recovery = true;
    setTimeout(() => bootstrap(session).catch((e) => notify(explain(e), true)), 0);
  });
} else render();
