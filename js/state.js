const companyPreference = () => config.appStoragePrefix + 'company:' + S.session.user.id;
const S = {
  session: null,
  companies: [],
  w: null,
  data: {},
  controller: new AbortController(),
  mode: 'login',
  recovery: location.hash.includes('type=recovery'),
  year: new Date().getFullYear(),
  month: '',
  page: 'dashboard',
  param: '',
  form: null,
};
const $ = (s, root = document) => root.querySelector(s),
  $$ = (s, root = document) => [...root.querySelectorAll(s)],
  data = (n) => S.data[n] || [],
  findRow = (n, id) => data(n).find((x) => x.id === id),
  company = () => S.companies.find((x) => x.id === S.w),
  member = () => data('workspace_members').find((x) => x.user_id === S.session?.user.id && x.active),
  admin = () => ['admin', 'owner'].includes(member()?.role),
  book = () => admin() || member()?.role === 'accountant',
  write = () => !!member() && member().role !== 'auditor',
  payroll = () => write() && (member().payroll || member().role === 'owner');
const actions = {},
  forms = {},
  changes = {},
  inputs = {},
  views = {};
function clearWorkspace() {
  S.controller.abort();
  S.controller = new AbortController();
  S.data = {};
  S.chat = null;
  S.w = null;
  S.form = null;
  S.preview = null;
  S.answers = null;
  S.logo = null;
  S.month = '';
  S.links = {};
  S.report = [];
  S.checks = null;
  S.bank = null;
  S.filter = null;
  S.sie = null;
  S.openingView = null;
  S.partnerImport = null;
  S.tableRows = [];
  $('#modal').close();
  if ($('#busy')) document.body.append($('#busy'));
  $('#modal').replaceChildren();
  delete forms.approveSalary;
  delete forms.confirm;
  $('#notice').hidden = true;
}
const period = () => {
  let m = S.month || '01',
    last = S.month || '12';
  return [S.year + '-' + m + '-01', S.year + '-' + last + '-' + new Date(S.year, +last, 0).getDate()];
};
const within = (x) => x.day >= period()[0] && x.day <= period()[1];
