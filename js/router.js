function route() {
  if (location.hash==='#exchange/history') history.replaceState(null,'','#settings/years');
  const [page, id] = location.hash.slice(1).split('/');
  S.page =
    Object.hasOwn(views, page) && !(page === 'payroll' && !payroll()) && !(page === 'editor' && !write())
      ? page
      : 'dashboard';
  S.param = id || '';
}
function openEditor(draft) {
  history.pushState(null, '', '#editor');
  S.form = draft;
  render();
  window.scrollTo(0, 0);
}
function go(path) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}
window.addEventListener('hashchange', () => {
  $('#modal').close();
  S.form = null;
  S.preview = null;
  S.filter = null;
  S.openingView = null;
  render();
  window.scrollTo(0, 0);
});
