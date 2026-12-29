const roles = {
  owner: 'Ägare',
  admin: 'Administratör',
  staff: 'Medarbetare',
  accountant: 'Redovisningskonsult',
  auditor: 'Revisor',
};
// Company-wide preferences guide the interface. Financial records and watch lists always take precedence.
const businessKinds = {consulting:'Konsulttjänster',digital:'Digitala tjänster och abonnemang',
  webshop:'Webbutik',store:'Fysisk butik',otherBusiness:'Annan verksamhet'};
const paymentKinds = {
  invoice:['Kundfaktura','Skapa och skicka i Bokpilot'],
  stripe:['Stripe','Anslut för direktimport'],
  benifex:['Benifex','Ladda upp PDF och specifikation'],
  epassi:['Epassi','Ladda upp PDF eller bild'],
  swish:['Swish','Bankutdrag och underlag'],
  transfer:['Banköverföring','Bankutdrag och underlag'],
  klarna:['Klarna','Manuell rapport · PDF eller bild'],
  shopify:['Shopify Payments','Manuell rapport · PDF eller bild'],
  card:['Kortterminal','Manuell rapport · PDF eller bild'],
  cash:['Kontanter','Manuellt underlag'],
  otherPayment:['Annat','Manuellt underlag'],
};
const salesProfile=()=>company()?.business_profile;
const usesPayment=k=>!salesProfile() || salesProfile()[k]===true;
const manualPayments=()=>Object.keys(paymentKinds).filter(k=>!['stripe','invoice','benifex','epassi'].includes(k) && salesProfile()?.[k]);
const showInvoices=()=>usesPayment('invoice') || data('invoices').length>0 || data('schedules').length>0;
const showStripe=()=>usesPayment('stripe') || ['connections','stripe_rows','stripe_invoices'].some(k=>data(k).length) ||
  currentPeriodChecks()?.some(x=>['stripe','stripeInvoices','payouts'].includes(x.flow));
const showPartner=k=>usesPayment(k) || !!profileYear()?.[k+'_months'] || currentPeriodChecks()?.some(x=>x.flow===k);
function salesLabel(){
  const partners=['benifex','epassi'].filter(showPartner).map(k=>paymentKinds[k][0]);
  return !partners.length || manualPayments().length ? 'Försäljningsunderlag' : partners.join(' & ');
}
function profileFields(profile={},creating=false){
  const option=(k,label,detail='')=>'<label class="pay-choice"><input type="checkbox" name="businessChoice" value="'+k+'" '+
    (profile[k]?'checked':'')+'><span>'+esc(label)+(detail?'<small>'+esc(detail)+'</small>':'')+'</span></label>';
  const list=(heading,items)=>'<fieldset class="pay-group"><legend>'+heading+'</legend><div>'+items.join('')+'</div></fieldset>';
  const stripe=!creating && data('connections')[0];
  return list('Vad gör företaget?',Object.entries(businessKinds).map(([k,label])=>option(k,label)))+
    list('Hur tar ni betalt?',Object.entries(paymentKinds).map(([k,[label,detail]])=>
      option(k,label,k==='stripe' && stripe ? (stripe.key_mode==='test'?'Testkonto anslutet':'Anslutet · direktimport'):detail)))+
    (creating?'<small>Välj flera om det behövs. Du kan ändra valen under Admin → Betalsätt. Vid AI-granskning av perioden ingår valda kategorier.</small>':'')+
    (stripe?'<small>Stripe är anslutet. Avmarkering stoppar synk vid periodkörning. Kontot förblir anslutet.</small>':'');
}
function readBusinessProfile(form,optional=false){
  const keys=new FormData(form).getAll('businessChoice');
  if(optional && !keys.length)return null;
  if(!keys.some(k=>Object.hasOwn(paymentKinds,k)))throw Error('Välj minst ett betalsätt.');
  return Object.fromEntries(keys.map(k=>[k,true]));
}
function selectedPaymentNames(){
  return Object.keys(paymentKinds).filter(k=>salesProfile()?.[k]).map(k=>paymentKinds[k][0]);
}
function paymentSettings(){
  const profile=salesProfile();
  const names=selectedPaymentNames();
  const summary=names.length?names.join(' · '):'Anpassa översikten och AI-ekonomens checklista';
  return '<div class="row spread mail-entry"><div><strong>Betalsätt</strong><small class="pay-summary">'+esc(summary)+'</small></div>'+
    (admin()?btn('editPayments',profile?'Ändra betalsätt':'Välj betalsätt',S.w,'','Settings'):'')+'</div>';
}
function paymentProfileForm(w,previous){
  const defaults=previous || {invoice:!!data('invoices').length,stripe:!!data('connections').length,
    benifex:!!profileYear()?.benifex_months,epassi:!!profileYear()?.epassi_months};
  return formBox('paymentProfile','<input type="hidden" name="previous" value="'+esc(JSON.stringify(previous))+'">'+profileFields(defaults)+
    '<small>Befintliga underlag och bevakningar finns kvar. Vid AI-granskning av perioden ingår valda kategorier.</small>'+
    '<div class="pay-save">'+submit('Spara betalsätt')+'</div>',null,w);
}
actions.editPayments=w=>{
  if(!admin() || S.w!==w)return;
  go('settings/payments');
};
forms.paymentProfile=async(_,form)=>{
  const w=S.w;
  if(!admin() || w!==form.dataset.id || !form.isConnected)throw Error('Öppna betalsätten igen.');
  await finance('business-profile',{profile:readBusinessProfile(form),previous:JSON.parse(form.elements.previous.value)},requestId(form));
  if(S.w!==w)return;
  const companies=await loadCompanies();
  if(S.w!==w)return;
  S.companies=companies;
  await refresh();
  if(S.w!==w || !form.isConnected)return;
  render();
  notify('Betalsätten är sparade.');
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
      companyFields({}) + '<details><summary>Verksamhet och betalsätt · valfritt</summary>'+profileFields({},true)+'</details>',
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
forms.company = async (p, f) => {
  delete p.businessChoice;
  await switched(await createCompany({ ...p, business_profile:readBusinessProfile(f,true), id:requestId(f) }));
};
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
const yearProfileFields = [
  ['legal_form','Företagsform',[['ab','Aktiebolag'],['sole','Enskild firma'],['hb','Handelsbolag'],
    ['kb','Kommanditbolag'],['association','Ekonomisk förening'],['other','Annan företagsform']]],
  ...[['vat_registration','Momsregistrerad'],['employer_registration','Registrerad som arbetsgivare']]
    .map(([key,title])=>[key,title,[['yes','Ja'],['no','Nej'],['changed','Ändrat under året']]]),
  ['reporting_framework','Redovisningsregelverk',[['k2','K2'],['k3','K3'],['other','Annat regelverk']]],
];
function profileYear() {
  return data('years').find(y=>y.workspace_id===S.w && y.year===S.year);
}
// Only describe the date coverage of loaded rule records. It is not a compliance check.
function missingRuleSets(year) {
  const covers=(kind,from,to)=>data('rules').some(r=>r.kind===kind && r.valid_from<=from && r.valid_to>=to);
  return [!covers('BAS',String(year),String(year)) && 'BAS-kontoplan',
    !covers('SE',year+'-01-01',year+'-12-31') && 'svenskt regelunderlag'].filter(Boolean);
}
function firstFiscalStart() {
  return String(company()?.first_fiscal_year_start || '').slice(0,10);
}
function yearProfilePanel() {
  const y=profileYear();
  if (!y) return panel('Företagsprofil',empty('Räkenskapsåret saknas. Kontrollera Perioder.')+link('periods','Till Perioder'));
  const line=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>';
  const labels=yearProfileFields.map(([key,label,options])=>[label,options.find(([k])=>k===y[key])?.[1]]);
  const count=labels.filter(([,v])=>v).length;
  const years=[y.year];
  if (!y.closed && y.year===Number(today().slice(0,4))) years.push(y.year+1);
  const warnings=years.map(year=>{
    const missing=missingRuleSets(year);
    return missing.length ? '<p class="profile-warning"><strong>'+year+'</strong> · Saknar '+esc(missing.join(' och '))+
      ' för hela året. Vissa åtgärder kan stoppas.</p>' : '';
  }).join('');
  return '<div class="year-profile">'+panel('Företagsprofil · '+y.year,
    '<p class="row"><span>Första räkenskapsårets startdatum</span><strong>'+esc(firstFiscalStart() || 'Ej angivet')+'</strong></p>'+
    '<dl>'+labels.map(([label,value])=>line(label,value||'Ej angivet')).join('')+'</dl>'+
    '<div class="row">'+badge(count+' av '+labels.length+' uppgifter angivna')+
      (y.closed ? badge('Stängt år') : '')+

      badge(data('accounts').length+' konton i kontoplanen')+'</div>'+
    warnings,
    admin() && !y.closed ? btn('yearProfile',count===labels.length?'Ändra profil':'Fyll i profil',y.id,'','Pencil') : ''
  )+'</div>';
}
actions.yearProfile = id => {
  const y=profileYear();
  if (!admin() || !y || y.closed || id!==y.id) throw Error('Öppna ett redigerbart räkenskapsår.');
  const fields=yearProfileFields.map(([key,label,options])=>
    select(key,label,[['','Ej angivet'],...options],y[key]||'',''));
  dialog('Företagsprofil · '+y.year,formBox('yearProfile',
    '<strong>'+esc(company().name)+' · '+esc(company().org)+'</strong>'+
    field('first_fiscal_year_start','Första räkenskapsårets startdatum',firstFiscalStart(),'date',
      'max="'+Math.min(...data('years').map(r=>r.year))+'-12-31"')+
    '<small>Gäller hela företaget. Ange datumet från den första årsredovisningen.</small>'+
    grid(fields[0],fields[3])+grid(fields[1],fields[2])+
    '<small>De fyra valen gäller bara det valda året. Lämna det du är osäker på tomt. Profilen ändrar inga bokningar, momsberäkningar eller löner.</small>',
    'Spara profil',y.id));
  const f=$('#modal form');
  f.dataset.revision=String(y.profile_revision);
  f.dataset.firstStart=firstFiscalStart();
  f.dataset.company=S.w;
};
forms.yearProfile = async (p,f) => {
  const y=profileYear(),w=S.w;
  if (!admin() || !y || y.closed || f.dataset.company!==w || y.id!==f.dataset.id)
    throw Error('Öppna profilen igen för valt företag och år.');
  await finance('year-profile',{...p,previous_fiscal_start:f.dataset.firstStart,year:y.year,profile_revision:Number(f.dataset.revision)},requestId(f));
  if (S.w!==w) return;
  const companies=await loadCompanies();
  if (S.w!==w) return;
  S.companies=companies;
  await refresh();
  if (S.w!==w || S.year!==y.year || !f.isConnected) return;
  $('#modal').close();
  render();
  notify('Företagsprofilen för '+y.year+' är sparad.');
};
const billingPath = 'settings/subscription';
function paymentReturnPath(isConnect) {
  return isConnect ? '#stripe' : '#' + billingPath;
}
// Shared by the drawer and route guard. Old #settings and #settings/years links stay valid.
function adminLinks(){
  return [
    ['settings','Mitt företag'],
    ['settings/years','Räkenskapsår'],
    ['settings/payments','Betalsätt'],
    ...(admin() ? [
      ['settings/users','Användare'],
      [billingPath,'Abonnemang'],
    ] : []),
    ['settings/companies','Fler företag'],
    ['settings/audit','Ändringslogg'],
  ];
}
function settingsPath(){
  const path='settings/'+S.param;
  return adminLinks().some(([id])=>id===path)?path:'settings';
}
function subscriptionPage(){
  const plan=data('plans').find(x=>x.slug==='standard' && x.active),account=data('entitlements')[0];
  return panel(
    'Bokpilot',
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
        : ''),
  );
}
function usersPage(){
  return panel(
    'Personer med åtkomst',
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
  );
}
function auditPage(){
  const entries=[...data('audit_log')].sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return panel(
    'Händelser',
    table(
      ['Tid', 'Område', 'Ändring', 'Referens'],
      entries
        .map((x) => [
          new Date(x.created_at).toLocaleString('sv-SE'),
          esc(x.subject),
          x.operation === 'INSERT' ? 'Skapad' : 'Ändrad',
          esc(x.object_id),
        ]),
    ),
  );
}
function companyDetails(c){
  return panel(
    c.name,
    formBox(
      'settings',
      `<p>${esc(c.org)} · ${c.method === 'cash' ? 'Kontantmetoden' : 'Faktureringsmetoden'}</p>` +
        companyFields(c) +
        (showStripe()?select(
          'stripe_vat',
          'Momsförslag för svenska Stripe-köp',
          [['', 'Välj vid granskning'], ...vatOptions.filter(([rate]) => rate > 0)],
          c.stripe_vat ?? '',
          '',
        ):'') +
        invoiceSeries(c) +
        field('file', 'Logotyp', '', 'file', 'accept="image/png,image/jpeg"'),
      'Spara uppgifter',
    ),
  );
}
function companyPage(){
  const c=company();
  const shortcut=(path,ic,title,detail)=>'<a class="year-jump" href="#'+path+'">'+icon(ic)+
    '<span><strong>'+esc(title)+'</strong><small>'+esc(detail)+'</small></span>'+icon('ChevronRight')+'</a>';
  const names=selectedPaymentNames();
  const quick=grid(shortcut('settings/years','BookOpen','Räkenskapsår','Ingående balanser för '+S.year),
    shortcut('settings/payments','CreditCard','Betalsätt',names.join(' · ') || 'Verksamhet och försäljning'));
  const mail='<div class="row spread mail-entry"><strong>E-post för fakturor</strong>'+
    btn('mailSettings','E-postinställningar','','','Mail')+'</div>';
  return quick+yearProfilePanel()+(admin()?mail+companyDetails(c):'');
}
function paymentPage(){
  if(!admin())return paymentSettings();
  const saved=salesProfile() || null;
  const stripe=showStripe()?link('stripe',data('connections').length?'Hantera Stripe':'Anslut Stripe','CreditCard','button'):'';
  return panel('Verksamhet och betalningar',paymentProfileForm(S.w,saved),stripe);
}
views.settings=()=>{
  const path=settingsPath();
  if(path==='settings/years')return openingSettings();
  if(path==='settings/audit')return auditPage();
  if(path==='settings/companies')return grid(panel('Lägg till företag',companyForm()),panel('Anslut med inbjudan',joinForm()));
  const content=path==='settings/users'?usersPage():
    path===billingPath?subscriptionPage():
    path==='settings/payments'?paymentPage():companyPage();
  return '<div class="admin-page">'+content+'</div>';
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
  if (S.w===w && admin() && S.page==='settings' && settingsPath()==='settings') showMailbox(options);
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
