const redirectBase = () =>
  ['localhost', '127.0.0.1'].includes(location.hostname)
    ? location.origin + location.pathname
    : config.siteUrl || location.origin + location.pathname;
async function authenticate(values, form) {
  const mode = form.dataset.mode,
    options = { emailRedirectTo: redirectBase() },
    email = values.email?.trim(),
    password = values.password;
  if (mode === 'reset') {
    await unwrap(db.auth.resetPasswordForEmail(email, { redirectTo: redirectBase() }));
    return notify('Kontrollera din inkorg för att fortsätta.');
  }
  if (mode === 'otp') {
    await unwrap(db.auth.signInWithOtp({ email, options: { ...options, shouldCreateUser: false } }));
    return notify('Öppna länken i ditt mejl för att fortsätta.');
  }
  if (mode === 'recovery') {
    await unwrap(db.auth.updateUser({ password }));
    S.recovery = false;
    return bootstrap(S.session, true);
  }
  if (mode === 'register') {
    try {
      let { session, user } = await unwrap(db.auth.signUp({ email, password, options }));
      if (user?.identities?.length === 0) throw Error('already registered');
      if (!session) notify('Bekräfta din e-post och logga sedan in.');
    } catch (e) {
      if (/already|registered/i.test(e.message))
        throw Error('This email may already work for sign-in. Sign in instead, or reset your password.');
      throw e;
    }
  } else await unwrap(db.auth.signInWithPassword({ email, password }));
}
async function logout() {
  if (S.session)
    try {
      sessionStorage.removeItem(companyPreference());
    } catch {}
  await unwrap(db.auth.signOut({ scope: 'local' }));
  clearWorkspace();
  S.session = null;
  S.companies = [];
  S.recovery = false;
  location.hash = '';
  render();
}
