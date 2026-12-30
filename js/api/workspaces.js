async function loadCompanies() {
  const companies = await allRows('workspaces', false);
  return companies.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}
async function syncProfile(user, accept = false) {
  const profile = await unwrap(db.from('profiles').select('id,email').eq('id', user.id).maybeSingle());
  if (accept || (profile && profile.email !== user.email))
    await unwrap(db.from('profiles').upsert({ id: user.id, email: user.email }));
  return !!profile || accept;
}
async function createCompany(p) {
  return unwrap(db.rpc('bokpilot_create_workspace', { p }));
}
async function joinCompany(code) {
  return unwrap(db.rpc('join_company', { code }));
}
async function selectCompany(id) {
  clearWorkspace();
  S.w = id;
  $('#app').innerHTML = '<div class="spinner"></div>';
  if (!id) return render();
  try {
    await refresh();
    if (S.w === id) {
      try {
        sessionStorage.setItem(companyPreference(), id);
      } catch {}
      render();
    }
  } catch (e) {
    if (S.w !== id) return;
    clearWorkspace();
    $('#app').innerHTML = panel(
      'Kunde inte öppna företaget',
      empty(explain(e)) + row(btn('reload', 'Försök igen'), btn('logout', 'Logga ut')),
    );
    return;
  }
}
async function refresh() {
  let w = S.w;
  if (!w) return;
  const memberships = await allRows('workspace_members');
  if (S.w !== w) return;
  let previousRole = member()?.role;
  S.data.workspace_members = memberships;
  if (!member()) {
    clearWorkspace();
    S.companies = await loadCompanies();
    return render();
  }
  const names = [
    'accounts',
    'years',
    'periods',
    'templates',
    'rates',
    'openings',
    'vouchers',
    'entries',
    'contacts',
    'products',
    'invoices',
    'invoice_corrections',
    'settlements',
    'schedules',
    'documents',
    'analyses',
    'bills',
    'imports',
    'matches',
    'bank_rows',
    ...(book() ? ['bank_suggestions','history_reviews','opening_drafts','past_books'] : []),
    'stripe_rows',
    'stripe_invoices',
    'plans_finance',
    'budgets',
    'forecasts',
    'closing_steps',
    'deliveries',
    'audit_log',
    'notes',
    'rules',
    'plans',
    ...(admin() ? ['connections', 'entitlements', 'payments', 'invites'] : []),
    ...(payroll() ? ['employees', 'trips', 'payroll_runs'] : []),
  ];
  const rows = await Promise.all(names.map((n) => allRows(n, !['rules', 'plans'].includes(n))));
  if (w !== S.w) return;
  S.data = { workspace_members: memberships, ...Object.fromEntries(names.map((n, i) => [n, rows[i]])) };
  const openYears=data('years').filter(y=>y.workspace_id===w && !y.closed).map(y=>y.year);
  if(openYears.length && !openYears.includes(S.year)){
    S.year=Math.max(...openYears);
    S.month='';
    S.sie=null;
    S.openingView=null;
  }
  await loadReport();
  if (previousRole && previousRole !== member()?.role) {
    $('#modal').close();
    render();
  }
  if (company()?.logo && !S.logo)
    try {
      const url = await signed(company().logo);
      if (S.w === w) S.logo = url;
    } catch {}
}
