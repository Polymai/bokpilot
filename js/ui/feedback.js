let noticeTimer;
function notify(msg, bad = false) {
  let el = $('#notice');
  el.className = bad ? 'error' : '';
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.hidden = true), bad ? 7000 : 2300);
}
function explain(e) {
  const t = e?.message || '';
  if (/invalid login/i.test(t)) return 'Kontrollera e-postadress och lösenord.';
  if (/timeout|abort/i.test(t)) return 'Åtgärden avbröts. Kontrollera status före nytt försök.';
  if (/duplicate key/i.test(t)) return 'Posten finns redan.';
  if (
    /fetch|schema cache|permission denied|not found|token|load failed|row.level|contains no rows|undefined|null value|invalid input/i.test(
      t,
    )
  )
    return 'Kunde inte hämta eller spara uppgifterna. Kontrollera åtkomst och försök igen.';
  return t.slice(0, 230) || 'Försök igen.';
}
async function run(fn, msg = 'Arbetar…', timeout = 90000, importing = false) {
  if (S.busy) return;
  let busy = $('#busy'),
    modal = $('#modal'),
    a = new AbortController();
  S.busy = a;
  if (modal.open) modal.append(busy);
  else document.body.append(busy);
  $('strong', busy).textContent = msg;
  busy.classList.toggle('importing', importing);
  busy.hidden = false;
  let timer = setTimeout(() => a.abort(), timeout);
  try {
    await Promise.race([
      fn(),
      new Promise((_, no) =>
        a.signal.addEventListener('abort', () => no(Error('Avbruten. Kontrollera status före nytt försök.'))),
      ),
    ]);
  } catch (e) {
    if (modal.open) {
      let err = $('.problem', modal);
      if (err) {
        err.textContent = explain(e);
        err.scrollIntoView({ block: 'nearest' });
      }
    } else notify(explain(e), true);
  } finally {
    clearTimeout(timer);
    S.busy = null;
    if (!S.leaving) busy.hidden = true;
    busy.classList.remove('importing');
    document.body.append(busy);
  }
}
function dialog(title, html) {
  let m = $('#modal');
  const busy = $('#busy');
  if (busy) document.body.append(busy);
  m.innerHTML = `<div class="row spread"><h2 id="modal-title">${esc(title)}</h2>${btn('close', 'Stäng', '', 'quiet', 'X')}</div><p role="alert" class="problem"></p>${html}`;
  if (!m.open) m.showModal();
}
actions.close = () => $('#modal').close();
actions.print = () => window.print();
actions.abort = () => S.busy?.abort();
function confirmAction(title, text, handler) {
  forms.confirm = async () => handler();
  dialog(title, formBox('confirm', `<p>${esc(text)}</p>`, 'Godkänn'));
}
function requestId(el) {
  return (el.dataset.key ||= crypto.randomUUID());
}
