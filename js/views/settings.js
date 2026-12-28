const roles = {
  owner: 'Ägare',
  admin: 'Administratör',
  staff: 'Medarbetare',
  accountant: 'Redovisningskonsult',
  auditor: 'Revisor',
};
const companyForm = () =>
  formBox(
    'company',
    field('name', 'Företagsnamn') +
      field('org', 'Organisationsnummer, 10 siffror', '', 'text', 'required pattern="[0-9]{10}"') +
      grid(
        select('method', 'Bokföringsmetod', [
          ['accrual', 'Faktureringsmetoden'],
          ['cash', 'Kontantmetoden'],
        ]),
        field('year', 'Räkenskapsår', today().slice(0, 4), 'number'),
      ) +
      companyFields({}),
    'Skapa företag',
  );
const companyFields = (c) =>
  field('address', 'Postadress', c.address, 'text', '') +
  grid(
    field('vat_id', 'Momsnummer', c.vat_id, 'text', ''),
    field('pay_to', 'Bankgiro eller konto', c.pay_to, 'text', ''),
  ) +
  select('vat_period', 'Momsperiod', ['Månad', 'Kvartal', 'År'], c.vat_period);
const joinForm = () => formBox('join', field('code', 'Inbjudningskod'), 'Anslut');
function onboarding() {
  return `<main class="content">${row(wordmark, btn('logout', 'Logga ut'))}<h1>Välkommen till Bokpilot</h1>${!S.profile ? panel('Aktivera ditt konto', `<p>Fortsätt med ${esc(S.session.user.email)} för att skapa en profil i Bokpilot.</p>` + btn('accept', 'Fortsätt', '', 'primary')) : grid(panel('Nytt företag', companyForm()), panel('Har du en inbjudan?', joinForm()))}</main>`;
}
actions.accept = async () => {
  await syncProfile(S.session.user, true);
  await bootstrap(S.session, true);
};
async function switched(id) {
  S.companies = await loadCompanies();
  await selectCompany(id);
  go('dashboard');
}
forms.company = async (p, f) => switched(await createCompany({ ...p, id: requestId(f) }));
forms.join = async (p) => switched(await joinCompany(p.code.trim()));
const accessFields = (x) =>
  grid(
    select('role', 'Roll', Object.entries(roles).slice(1), x.role || 'staff'),
    select(
      'payroll',
      'Tillgång till lön',
      [
        ['false', 'Nej'],
        ['true', 'Ja'],
      ],
      x.payroll,
    ),
  );
function invoiceSeries(c) {
  if (!Number.isInteger(c.invoice_next)) return '';
  const locked = data('invoices').some(
    (i) => ['invoice', 'credit'].includes(i.kind) && /^\d{4}-\d+$/.test(i.number),
  );
  return (
    (locked
      ? '<p>Fakturor och krediter delar en aktiv nummerserie. Startnumret är låst.</p>'
      : field(
          'invoice_start',
          'Startnummer för fakturor och krediter',
          c.invoice_next,
          'number',
          'min="1" max="999999999" step="1" required',
        ) + '<p>Startnumret låses när den första fakturan eller krediten i den nya serien utfärdas.</p>') +
    '<p>Dokumentets år läggs till automatiskt. Offerter har en egen serie med prefixet OFF.</p>'
  );
}
views.settings = () => {
  const c = company(),
    plan = data('plans').find((x) => x.slug === 'standard' && x.active),
    account = data('entitlements')[0];
  return (
    (admin()
      ? '<div class="row spread mail-entry"><div><strong>E-post för fakturor</strong><p>Välj avsändare för fakturor, offerter och påminnelser.</p></div>'+
        btn('mailSettings','E-postinställningar','','','Mail')+'</div>'+grid(
          panel(
            c.name,
            formBox(
              'settings',
              `<p>${esc(c.org)} · ${c.method === 'cash' ? 'Kontantmetoden' : 'Faktureringsmetoden'}</p>` +
                companyFields(c) +
                select(
                  'stripe_vat',
                  'Momsförslag för svenska Stripe-köp',
                  [['', 'Välj vid granskning'], ...vatOptions.filter(([rate]) => rate > 0)],
                  c.stripe_vat ?? '',
                  '',
                ) +
                invoiceSeries(c) +
                field('file', 'Logotyp', '', 'file', 'accept="image/png,image/jpeg"'),
              'Spara uppgifter',
            ),
          ),
          panel(
            'Abonnemang',
            `<p>${window.__POLYMAI_STRIPE_CONFIG__.mode === 'test' ? 'Testläge · ' : ''}${esc(account?.status || 'Inget abonnemang')}</p>` +
              (plan
                ? `<h3>${money(plan.price_amount)} per månad exkl. moms</h3><p>Ett företag · inga användningsgränser</p>` +
                  (account?.status === 'active'
                    ? badge('Aktivt')
                    : btn('checkout', 'Starta abonnemang', plan.slug, 'primary'))
                : empty('Pris saknas.')) +
              (account ? btn('portal', 'Hantera abonnemang') : empty('Ingen tidigare betalningshistorik.')) +
              (account
                ? table(
                    ['Betalning', 'Inkl. moms'],
                    data('payments').map((x) => [
                      esc(
                        { paid: 'Betald', pending: 'Väntar', expired: 'Utgången', failed: 'Avbruten' }[
                          x.status
                        ] || x.status,
                      ),
                      x.amount_total == null ? '–' : numberCell(x.amount_total),
                    ]),
                  )
                : '') +
              link('stripe', 'Anslut företagets Stripe-konto', 'CreditCard'),
          ),
        ) +
        panel(
          'Användare',
          table(
            ['E-post', 'Roll', 'Åtkomst', ''],
            data('workspace_members').map((x) => [
              esc(x.email),
              roles[x.role],
              x.active ? 'Aktiv' : 'Inaktiv',
              x.role !== 'owner' && x.user_id !== S.session.user.id ? btn('member', 'Ändra', x.id) : '',
            ]),
          ) +
            formBox(
              'invite',
              field('email', 'Bjud in via personlig kod', '', 'email') + accessFields({}),
              'Skapa kod',
            ) +
            data('invites')
              .filter((i) => !i.accepted && Date.parse(i.expires) > Date.now())
              .map(
                (i) =>
                  `<p>${esc(i.email)} · giltig till ${i.expires.slice(0, 10)}<br><code>${i.id}</code></p>`,
              )
              .join(''),
        )
      : '') +
    grid(panel('Lägg till företag', companyForm()), panel('Anslut med inbjudan', joinForm())) +
    panel(
      'Revisionshistorik',
      table(
        ['Tid', 'Område', 'Ändring', 'Referens'],
        data('audit_log')
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((x) => [
            new Date(x.created_at).toLocaleString('sv-SE'),
            esc(x.subject),
            x.operation === 'INSERT' ? 'Skapad' : 'Ändrad',
            esc(x.object_id),
          ]),
      ),
    )
  );
};
forms.settings = async (p, f) => {
  if (f.elements.invoice_start?.defaultValue === p.invoice_start) delete p.invoice_start;
  if (p.file.size) {
    p.logo = (await upload(p.file, 'logo')).path;
    S.logo = null;
  }
  delete p.file;
  await finance('settings', p, requestId(f));
  S.companies = await loadCompanies();
  await reloadView();
};
actions.member = (id) => {
  let x = findRow('workspace_members', id);
  dialog(
    'Behörigheter',
    formBox(
      'member',
      accessFields(x) +
        select(
          'active',
          'Aktiv',
          [
            ['true', 'Ja'],
            ['false', 'Nej'],
          ],
          x.active,
        ),
      'Spara',
      id,
    ),
  );
};
for (const a of ['member', 'invite'])
  forms[a] = (p, f) => commit(a, { ...p, id: f.dataset.id || null }, requestId(f));
actions.checkout = (slug) => redirect('create-checkout-session', { plan_key: slug });
actions.portal = () => redirect('create-billing-portal');

actions.mailSettings = async () => {
  const w=S.w;
  if (!admin()) return;
  const options=await edge('mail-settings');
  if (S.w===w && admin() && S.page==='settings') showMailbox(options);
};
function showMailbox({providers,current}) {
  const selected = providers.find(p=>p.id===current?.provider);
  const title = current ? badge('Sparat konto') + ' ' + esc(current.address) : 'Välj den tjänst som hanterar företagets e-post.';
  const body = '<div class="mail-from">'+title+'</div>' +
    select('provider','E-posttjänst',[['','Välj tjänst'],...providers.map(p=>[p.id,p.label])],selected?.id||'')+
    '<div class="mail-host" hidden><span></span><small></small></div>'+
    field('name','Avsändarnamn',current?.name||company().name,'text','required maxlength="100"')+
    field('address','E-postadress',current?.address||'','email','required maxlength="254" autocomplete="off"')+
    '<label><span data-pass-label>Lösenord</span><input type="password" name="password" maxlength="1024" autocomplete="new-password"></label>'+
    '<small data-mail-hint></small>'+
    '<div class="mail-file" data-imap hidden>Skickade mejl med bilagor sparas automatiskt i Skickat på one.com.'+
      (current?.provider==='one' ? btn('checkSentFolder','Kontrollera Skickat',S.w,'quiet','Mail') : '')+'</div>'+
    '<label class="mail-file"><input type="checkbox" name="copySelf" '+(current?.copySelf?'checked':'')+'> Skicka alltid en dold kopia till avsändaradressen'+
    '<small>Gäller nya fakturor, påminnelser, kreditfakturor och offerter som skickas via e-post.</small></label>'+
    '<div data-mail-result role="status"></div>'+
    '<div class="row spread"><button type="submit" value="test">Testa anslutning</button>'+
    '<button type="submit" class="primary" value="save">Testa och spara</button></div>'+
    (current ? btn('removeMailbox','Koppla från kontot',S.w,'quiet') : '');
  dialog('E-post för fakturor',formBox('mailSettings',body,null,S.w));
  const f=$('#modal form'), el=f.elements;
  function update(event) {
    const provider=providers.find(p=>p.id===el.provider.value);
    const same=current && current.provider===provider?.id && current.address===el.address.value.trim();
    const google=provider?.id==='gmail', host=$('.mail-host',f);
    if(event?.target===el.provider) el.password.value='';
    host.hidden=!provider;
    $('[data-imap]',f).hidden=provider?.id!=='one';
    const test=$('[data-do=checkSentFolder]',f);
    if(test) test.hidden=!same||!!el.password.value;
    $('span',host).textContent=provider ? provider.host+' · Port '+provider.port+' · TLS' : '';
    $('small',host).textContent=google ? 'Använd ett applösenord från Google. Det kräver tvåstegsverifiering och stöd i kontot.' :
      'Server och kryptering fylls i automatiskt.';
    $('[data-pass-label]',f).textContent=(google?'Applösenord':'Lösenord')+(same?' (valfritt)':'');
    el.password.required=!same;
    el.password.placeholder=same?'Behåll sparat lösenord':'';
    $('[data-mail-hint]',f).textContent=same ? 'Lämna tomt för att fortsätta använda det sparade lösenordet.' :
      'Kontot testas innan det sparas. Inget mejl skickas.';
    $('[data-mail-result]',f).textContent='';
    $('#modal .problem').textContent='';
  }
  f.addEventListener('input',update);
  $('#modal').addEventListener('close',()=>{el.password.value='';},{once:true});
  update();
}
actions.checkSentFolder=async (w,button)=>{
  if (!admin() || S.w!==w) return;
  const form=button.form, notice=$('[data-mail-result]',form);
  notice.textContent='Öppnar Skickat med läsbehörighet…';
  try {
    const result=await edge('mail-sent-check');
    if (form.isConnected && S.w===w && result.readable)
      notice.textContent='Mappen Skickat på one.com är tillgänglig. Inget mejl skickades eller sparades.';
  } catch (e) { notice.textContent=''; throw e; }
};
forms.mailSettings=async (p,f,button)=>{
  if (!admin() || S.w!==f.dataset.id) throw Error('Öppna inställningarna igen.');
  const save=button?.value==='save';
  $('[data-mail-result]',f).textContent='';
  const result=await edge(save?'mail-save':'mail-test',{...p,copySelf:f.elements.copySelf.checked});
  if (!f.isConnected || S.w!==f.dataset.id || !$('#modal').open) return;
  if (save) {
    f.elements.password.value='';
    showMailbox(result);
  }
  $('#modal [data-mail-result]').textContent=save?'Anslutningen fungerar. Kontot är sparat.':'Anslutningen fungerar. Inga ändringar har sparats.';
};
actions.removeMailbox=w=>{
  if (!admin() || S.w!==w) return;
  $('#modal form').elements.password.value='';
  confirmAction('Koppla från e-postkontot','Företaget kan inte skicka fakturor eller påminnelser via mejl förrän ett konto ansluts igen.',async()=>{
    if (!admin() || S.w!==w) return;
    const result=await edge('mail-disconnect');
    if (S.w===w) showMailbox(result);
  });
};
