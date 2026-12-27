function authView() {
  const mode = S.recovery ? 'recovery' : S.mode,
    login = mode === 'login',
    reg = mode === 'register',
    pass = mode === 'recovery';
  const [heading, sub, cta] = {
    login: ['Välkommen tillbaka', 'Logga in för att fortsätta till Bokpilot.', 'Logga in'],
    register: ['Skapa konto', 'Kom igång med företagets bokföring.', 'Skapa konto'],
    reset: ['Glömt lösenordet?', 'Ange din e-post så skickar vi en återställningslänk.', 'Skicka länk'],
    recovery: ['Nytt lösenord', 'Välj ett nytt lösenord för ditt konto.', 'Spara lösenord'],
    otp: ['Logga in med länk', 'Vi skickar en engångslänk till din e-post.', 'Skicka länk'],
  }[mode];
  return `<main class="auth"><section class="auth-pane">${wordmark}
 <div class="login"><h1>${heading}</h1><p>${sub}</p>
 <form data-form="auth" data-mode="${mode}" class="stack">
 ${!pass ? `<label>E-postadress<span class="with-icon">${icon('Mail')}<input aria-label="E-postadress" name="email" placeholder="namn@foretag.se" autocomplete="email" type="email" required></span></label>` : ''}
 ${login || reg || pass ? `<div class="pass"><label>Lösenord<span class="with-icon">${icon('LockKeyhole')}<input aria-label="Lösenord" name="password" placeholder="${login ? 'Ange ditt lösenord' : 'Minst 8 tecken'}" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" required minlength="${login ? 1 : 8}"></span></label><button type="button" data-do="eye" aria-label="Visa lösenord">${icon('Eye')}</button>${login ? btn('authMode', 'Glömt lösenord?', 'reset', 'quiet') : ''}</div>` : ''}
 ${submit(cta, 'ArrowRight')}</form>
 ${login ? `<div class="or"><span>eller</span></div>${btn('authMode', 'Logga in med engångslänk', 'otp', 'wide', 'Mail')}` : ''}
 <div class="join">${login ? 'Har du inget konto? ' : ''}${btn('authMode', login ? 'Skapa konto' : 'Tillbaka till inloggning', login ? 'register' : 'login', 'quiet')}</div></div>
 <div class="trust">${icon('ShieldCheck')}<span>Sign-in is handled securely by Supabase. If you have used another service from the same provider, the same account may work here.</span></div></section>
 <div class="scene" aria-hidden="true"></div></main>`;
}
actions.authMode = (id) => {
  S.mode = id;
  if (S.recovery) return logout();
  render();
};
actions.eye = (_, el) => {
  let input = $('input', el.parentElement);
  let show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  el.innerHTML = icon(show ? 'EyeOff' : 'Eye');
  el.setAttribute('aria-label', show ? 'Dölj lösenord' : 'Visa lösenord');
};
forms.auth = authenticate;
