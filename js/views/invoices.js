async function archiveInvoice({ id }) {
  try {
    await edge('invoice-pdf', { id });
    await refresh();
  } catch {
    notify('Dokumentet är utfärdat. Välj Ladda ner PDF för att försöka arkivera på nytt.', true);
  }
}
function draftActions(x) {
  if (!write()) return '';
  const review = x.kind === 'invoice' && x.ready_to_issue;
  return row(
    review ? btn('withdrawDraft','Dra tillbaka och redigera',x.id,'','Pencil')
      : link('editor/' + x.id, 'Redigera', 'Pencil', 'button'),
    btn('previewInvoice', 'Förhandsgranska PDF', x.id, '', 'Eye'),
    x.is_test ? btn('deleteTest','Radera testfaktura',x.id,'danger') :
      x.kind==='invoice' ? btn('markTest','Markera som test',x.id) : '',
    !book() || review || x.is_test ? '' : x.kind === 'quote'
      ? btn('issue', 'Utfärda offert', x.id, 'primary') : btn('prepareDraft','Gå till granskning',x.id,'primary'),
  );
}
function deliveryOptions(x) {
  return panel('Välj hur fakturan ska skickas',
    '<p>Du kan fortfarande ändra allt. Fakturan får sitt nummer och låses först när du utfärdar den.</p>' +
    (book() ? row(btn('composeDraft','Förbered e-post',x.id,'primary','Mail'),
      btn('issuePdf','Utfärda och ladda ner PDF',x.id,'','Download'))
      : '<p>En användare med bokföringsbehörighet kan utfärda fakturan.</p>'));
}
function canRestoreInvoice(i) {
  return book() && i?.kind==='invoice' && i.status==='issued' && i.number && i.paid===0 && !i.booked && !i.voucher_id &&
    !data('settlements').some(s=>s.invoice_id===i.id) &&
    !data('vouchers').some(v=>v.external_key==='invoice:'+i.id) &&
    !data('documents').some(d=>d.invoice_id===i.id && d.voucher_id) &&
    !data('deliveries').some(d=>d.invoice_id===i.id && d.status!=='Misslyckad') &&
    !data('invoices').some(d=>d.original_id===i.id) &&
    !data('periods').some(p=>p.month===i.day.slice(0,7) && p.locked) &&
    !data('years').some(y=>y.year===Number(i.day.slice(0,4)) && y.closed);
}
actions.restoreInvoice = id => {
  const x=findRow('invoices',id);
  if (!canRestoreInvoice(x)) throw Error('Kontrollera fakturans status och uppdatera sidan.');
  const recurring=data('schedules').some(s=>s.invoice_id===id && s.active);
  dialog('Återställ till utkast',formBox('restoreInvoice',
    '<strong>Faktura '+esc(x.number)+' · '+esc(x.customer.name)+' · '+money(x.total)+'</strong>' +
    '<p>Den nuvarande fakturan markeras som makulerad och sparas i historiken. Du får ett redigerbart utkast med den senaste texten. Ett nytt nummer tilldelas när du utfärdar fakturan igen.</p>' +
    (recurring ? '<p>Månadsupprepningen stoppas.</p>' : '') +
    '<p>Ingen kreditfaktura skapas och inget mejl skickas.</p>' +
    '<label><input type="checkbox" name="not_sent" required> Jag bekräftar att kunden aldrig fått eller haft tillgång till fakturan, inte heller via egen e-post, länk eller utskrift.</label>',
    'Bekräfta och redigera',id));
  const f=$('#modal form');
  f.dataset.workspace=S.w;
  f.dataset.revision=String(x.revision);
  f.dataset.textRevision=String(textHistory(id).length);
};
forms.restoreInvoice = async ({not_sent},f) => {
  const id=f.dataset.id, w=S.w;
  if (not_sent!=='on' || w!==f.dataset.workspace || !canRestoreInvoice(findRow('invoices',id)))
    throw Error('Kontrollera fakturan och bekräfta att den inte skickats.');
  const result=await finance('draft',{id,stage:'restore',not_sent:true,revision:Number(f.dataset.revision),
    text_revision:Number(f.dataset.textRevision)},requestId(f));
  if (S.w!==w) return;
  await refresh();
  if (S.w!==w || !f.isConnected || S.param!==id) return;
  $('#modal').close();
  go('editor/'+result.id);
  notify('Utkastet är sparat. Det gamla fakturanumret finns kvar i historiken.');
};
function voidedInvoice(x) {
  const next=data('invoices').find(d=>d.original_id===x.id);
  return row(link('invoices','Till listan','ArrowLeft'),badge('Makulerad')) +
    panel('Faktura '+esc(x.number)+' · '+esc(x.customer.name),
      '<p>Makulerad vid återställning till utkast. Fakturan ska inte betalas.</p>' +
      (next ? row(link('invoices/'+next.id,next.number ? 'Öppna faktura '+next.number : 'Öppna utkast','ArrowRight','button primary')) : '')) +
    panel('Historik',correctionHistory(x,textHistory(x.id)));
}
const deliveryTime = date => new Date(date).toLocaleString('sv-SE',{timeZone:'Europe/Stockholm'});
function deliverySummary(s) {
  return '<div class="delivery-summary">'+row(badge(s.status),'<small>'+esc(deliveryTime(s.receipt?.respondedAt||s.created_at))+'</small>')+
    '<div>'+esc(s.recipient)+'</div>'+btn('deliveryReceipt','Visa utskickskvitto',s.id,'quiet','Mail')+'</div>';
}
function currentDelivery(id) {
  const d=findRow('deliveries',id);
  if (!d || d.workspace_id!==S.w || d.invoice_id!==S.param) throw Error('Öppna fakturan igen.');
  return d;
}
actions.deliveryReceipt = id => {
  const d=currentDelivery(id), r=d.receipt, x=findRow('invoices',d.invoice_id);
  const field=(k,v)=>v ? '<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>' : '';
  const time=r?.respondedAt||d.created_at;
  const accepted=d.status==='Skickad';
  const attachment=r?.path && r.filename ? '<div class="mail-file">'+row('<strong>'+esc(r.filename)+'</strong>',
    btn('receiptPdf','Hämta bilaga',id,'','Download'))+
    '<small>'+esc(r.bytes)+' byte · Kopian kontrolleras mot utskickets kontrollsumma.</small></div>' : '';
  const message=typeof r?.text==='string' ? '<div class="receipt-message">'+
    row('<strong>Meddelande</strong>',r.eml ? btn('receiptMail','Hämta mejl (.eml)',id,'quiet','Download') : '')+
    '<p dir="auto">'+esc(r.text)+'</p></div>' : (r ? '<small>Mejltexten sparades inte vid det här utskicket.</small>' : '');
  const info=!r && d.status==='Misslyckad' ? 'Utskicket misslyckades. Ingen separat bilaga finns på kvittot.' :
    !r ? 'För det här utskicket finns bara historik. Mejltexten, serverns exakta svar och en separat kopia av mejlbilagan saknas.' :
    accepted ? 'E-postservern accepterade mejlet. Det bekräftar inte att det nått inkorgen eller öppnats.' :
    d.status==='Delvis skickad' ? 'Servern bekräftade bara vissa adresser. Kontrollera mottagarna innan du skickar något igen.' :
    d.status==='Misslyckad' ? 'Utskicket misslyckades.' : 'Utskicket har inte kunnat bekräftas. Kontrollera innan du skickar igen.';
  dialog('Utskickskvitto','<section class="delivery-receipt">'+
    row('<strong>'+esc(documentName(x)+' '+x.number)+'</strong>',badge(d.status))+
    '<dl>'+field(r?.respondedAt?'Serversvar':'Påbörjat',deliveryTime(time)+' · svensk tid')+
    field('Från',r?.from)+field('Till',r?.to||d.recipient)+field('Kopia',r?.cc?.join(', '))+
    field('Dold kopia',r?.bcc)+field('Ämne',r?.subject)+
    field('one.com',r?.oneSent==='saved'?'Kopia sparad i Skickat':r?.oneSent==='unconfirmed'?'Kopia i Skickat ej bekräftad. Kontrollera webbmejlen innan du gör något mer.':'')+
    (accepted?'':field('Accepterade',r?.accepted?.join(', ')))+field('Nekade',r?.rejected?.join(', '))+
    '</dl>'+message+attachment+'<p>'+esc(info)+'</p>'+
    (r?.response||r?.messageId ? '<details><summary>Tekniskt kvitto</summary><dl>'+
      field('SMTP-svar',r.response)+field('Meddelande-ID',r.messageId)+field('SHA-256',r.sha256)+'</dl></details>' : '')+
    '</section>');
};
actions.receiptPdf = id => downloadReceipt(id,false);
actions.receiptMail = id => downloadReceipt(id,true);
async function downloadReceipt(id,email) {
  const d=currentDelivery(id),r=d.receipt,w=S.w,file=email?r?.eml:r;
  if (!file?.path?.startsWith(w+'/mail/'+d.invoice_id+'/') || !/^[a-f0-9-]{36}$/.test(file.path.split('/').slice(3).join('/')))
    throw Error('Den sparade kopian saknas.');
  const blob=await unwrap(db.storage.from(bucket).download(file.path));
  if (blob.size!==file.bytes || await hashBytes(await blob.arrayBuffer())!==file.sha256 ||
      (!email && await blob.slice(0,5).text()!=='%PDF-'))
    throw Error('Filen stämmer inte med utskickskvittot.');
  if (w===S.w && S.param===d.invoice_id)
    downloadInvoice(blob,r.filename.replace(/\.pdf$/i,''),email?'.eml':'.pdf');
}
function invoiceDetail(x) {
  if (x.status==='voided') return voidedInvoice(x);
  const history = textHistory(x.id), copy = invoiceCopy(x,history), draft = x.status === 'draft',
    schedule = data('schedules').find((s) => s.invoice_id === x.id);
  return (
    row(
      link(x.is_test ? 'invoices/test' : 'invoices', 'Till listan', 'ArrowLeft'),
      badge(statusText(x)),
      draft ? draftActions(x) : '',
      canRestoreInvoice(x) ? btn('restoreInvoice','Återställ till utkast',x.id) : '',
      x.kind === 'invoice' && !x.is_test && write() ? btn('duplicateInvoice','Duplicera',x.id) : '',
      x.kind === 'invoice' && ['issued','paid','partial'].includes(x.status) && book()
        ? btn('correctInvoice','Korrigera faktura',x.id,'','Pencil') : '',
      x.kind === 'quote' && write() ? btn('convert', 'Skapa faktura', x.id) : '',
      x.kind === 'invoice' && ['issued', 'partial'].includes(x.status) && book()
        ? row(
            btn('pay', 'Registrera betalning', 'invoice/' + x.id, 'primary'),
            btn('remind', 'Påminn', x.id),
            !x.paid ? btn('credit', 'Kreditera', x.id) : '',
          )
        : '',
      x.kind === 'invoice' && !draft && x.status !== 'credited' && write()
        ? btn('schedule', schedule?.active ? 'Pausa månadsvis' : 'Upprepa månadsvis', x.id)
        : '',
      schedule?.active && schedule.next_day <= today() && book()
        ? btn('repeat', 'Skapa nästa utkast', x.id)
        : '',
    ) +
    (draft && x.original_id ? row(link('invoices/'+x.original_id,'Visa makulerat original')) : '') +
    (x.is_test ? '<p>Enbart för test. Fakturan får inget nummer, kan inte skickas och påverkar inte bokföringen.</p>' : '') +
    (draft && x.ready_to_issue ? deliveryOptions(x) : '') +
    (draft ? '' : `<div class="row invoice-actions" data-print-title="${esc(invoiceFilename(copy))}" role="group" aria-label="Dokumentåtgärder">
      ${btn('issuedPreview', 'Förhandsgranska PDF', x.id, '', 'Eye')}
      ${btn('print', 'Skriv ut', '', '', 'Printer')}
      ${btn('pdf', 'Ladda ner PDF', x.id, 'primary', 'Download')}
      ${write() ? btn('email', 'Skicka via e-post', x.id, '', 'Mail') : ''}
    </div>`) +
    (draft ? invoicePaper(copy) : grid(
      invoicePaper(copy),
      panel(
        'Historik',
        `<p>Betalt ${money(x.paid)}</p>${x.voucher_id ? link('accounting/' + x.voucher_id, 'Öppna verifikation') : ''}${x.original_id ? link('invoices/' + x.original_id, 'Ursprungsfaktura') : ''}` +
          data('settlements')
            .filter((s) => s.invoice_id === x.id)
            .map((s) => row(link('accounting/' + s.voucher_id, s.day), money(s.amount)))
            .join('') +
          data('deliveries')
            .filter((s) => s.invoice_id === x.id)
            .sort((a,b)=>b.created_at.localeCompare(a.created_at))
            .map(deliverySummary)
            .join('') +
          correctionHistory(x,history) +
          (schedule?.active ? '<p>Nästa utkast ' + schedule.next_day + '</p>' : ''),
      ),
    ))
  );
}
views.invoices = () => {
  let x = findRow('invoices', S.param);
  if (x) return invoiceDetail(x);
  const correction = findRow('invoice_corrections',S.param);
  if (correction) return correctionDetail(correction);
  const filter = S.param || 'all',
    rows = data('invoices')
      .filter(i => filter === 'test' ? i.is_test : filter === 'voided' ? i.status === 'voided' :
        !i.is_test && i.status !== 'voided')
      .filter((i) =>
        filter === 'open'
          ? openInvoices().includes(i)
          : filter === 'repeat'
            ? data('schedules').some((s) => s.active && s.invoice_id === i.id)
            : filter === 'quote'
              ? i.kind === 'quote'
              : true,
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    tabs(
      'invoices',
      { all: 'Aktuella', open: 'Kundreskontra', quote: 'Offerter', repeat: 'Återkommande', test: 'Testfakturor', voided: 'Makulerade' },
      filter,
    ) +
    panel(
      filter==='test' ? 'Testfakturor' : filter==='voided' ? 'Makulerade fakturor' : 'Försäljning',
      table(
        ['Dokument', 'Kund', 'Datum', 'Förfaller', 'Status', 'Totalt', 'Kvar'],
        rows.map((i) => [
          link(
            'invoices/' + i.id,
            { quote: 'Offert', credit: 'Kredit', invoice: 'Faktura' }[i.kind] +
              ' ' +
              (i.number || (i.ready_to_issue ? '· granskning' : '· utkast')),
          ) + (i.status==='draft' && !i.ready_to_issue && write() ? ' ' + link('editor/' + i.id,'Redigera','Pencil','button quiet') : '') +
            (textHistory(i.id).length ? ' ' + badge('Texträttelse') : ''),
          esc(i.customer.name),
          i.day,
          i.due,
          badge(statusText(i)),
          numberCell((i.kind === 'credit' ? -1 : 1) * i.total),
          numberCell(openInvoices().includes(i) ? i.total - i.paid : 0),
        ]),
        'Inga dokument i urvalet.',
      ),
      write() ? link('editor', 'Ny faktura eller offert', 'Plus', 'button primary') : '',
    )
  );
};
function confirmTestAction(id, remove) {
  const x=findRow('invoices',id), w=S.w;
  if (!write() || x?.kind!=='invoice' || x.status!=='draft' || x.number || !!x.is_test!==remove)
    throw Error('Öppna utkastet igen.');
  const summary=x.customer.name+' · '+money(x.total)+'. ';
  confirmAction(remove ? 'Radera testfaktura?' : 'Markera som test?', summary+(remove ?
    'Testutkastet tas bort permanent.' : 'Utkastet flyttas till Testfakturor. Det kan inte längre utfärdas eller skickas.'), async () => {
    if (w!==S.w || S.param!==id) throw Error('Öppna utkastet igen.');
    await finance('draft',{id,revision:x.revision,stage:remove?'delete-test':'test'});
    if (w!==S.w) return;
    await refresh();
    if (w!==S.w || S.param!==id) return;
    $('#modal').close();
    if (remove) go('invoices/test');
    else render();
    notify(remove?'Testfakturan är raderad.':'Markerad som test.');
  });
}
actions.markTest = id => confirmTestAction(id,false);
actions.deleteTest = id => confirmTestAction(id,true);
async function moveDraft(id,stage) {
  const x=findRow('invoices',id), w=S.w;
  if (!write() || !x || x.status!=='draft' || x.kind!=='invoice') throw Error('Öppna utkastet igen.');
  await finance('draft',{id,revision:x.revision,stage});
  if (w!==S.w) return;
  await refresh();
  if (w!==S.w || S.param!==id) return;
  if (stage==='edit') go('editor/'+id);
  else render();
}
actions.withdrawDraft = id => moveDraft(id,'edit');
actions.prepareDraft = id => moveDraft(id,'ready');
function checkIssue(i) {
  if (!book() || i?.status!=='draft') throw Error('Öppna utkastet på nytt. Bokföringsbehörighet krävs.');
  if (i.kind==='invoice' && !i.ready_to_issue) throw Error('Gå till granskning först.');
  if (!company().address || !company().vat_id || !company().pay_to)
    return dialog(
      'Komplettera företaget',
      empty('Adress, momsnummer och betalningsuppgifter krävs innan du utfärdar dokument.') +
        link('settings', 'Öppna inställningar'),
    );
  if (i.lines.some((l) => l.vat === 0) && !i.memo?.trim())
    throw Error('Ange grund för momsfrihet i villkoren.');
  return true;
}
actions.issue = id => {
  const i=findRow('invoices',id);
  if (i?.kind!=='quote' || !checkIssue(i)) return;
  confirmAction('Utfärda offert', i.customer.name + ' · ' + money(i.total) + ' · Uppgifterna låses. Inget skickas automatiskt. Du kan sedan ladda ner PDF-filen eller skicka den via e-post.', () =>
    commit('issue', { id, total: i.total, revision: i.revision }, 'issue:' + id, archiveInvoice),
  );
};
// The transaction allocates the number once. Transport retries use the issued document.
async function finalizeDraft(x,delivery,el) {
  const w=S.w, id=x.id, signal=S.busy.signal;
  if (x?.kind!=='invoice' || !checkIssue(x)) return;
  await draftPdf(x);
  if (S.w!==w || S.param!==id || signal.aborted || !el.isConnected ||
      (delivery==='email' && !$('#modal').open)) return;
  const r=await finance('issue',{id,revision:x.revision,total:x.total,delivery},requestId(el));
  if (S.w!==w || signal.aborted || r.id!==id) return;
  try {
    await refresh();
  } catch {
    throw Error('Fakturan är utfärdad. Ladda om och kontrollera historiken innan du försöker igen.');
  }
  if (S.w!==w || signal.aborted || S.param!==id) return;
  const issued=findRow('invoices',id);
  if (!issued?.number || issued.status!=='issued' || issued.revision!==x.revision || textHistory(id).length)
    throw Error('Fakturan har ändrats. Ladda om och kontrollera den.');
  render();
  return issued;
}
actions.issuePdf = async (id,el) => {
  const issued=await finalizeDraft(findRow('invoices',id),'pdf',el);
  if (!issued) return;
  try {
    await issuedPdf(id,false);
  } catch {
    throw Error('Faktura '+issued.number+' är utfärdad. Välj Ladda ner PDF igen på samma faktura.');
  }
};
actions.credit = (id) =>
  confirmAction('Helkreditera', 'Skapa en kreditfaktura och återför bokningen?', () =>
    commit('credit', { id, day: today() }, 'credit:' + id, archiveInvoice),
  );
actions.convert = (id) => {
  const x = findRow('invoices', id);
  openEditor({
    kind: 'invoice',
    lines: x.lines,
    customer_id: x.customer_id,
    total: x.total,
    customer: x.customer,
  });
};
actions.schedule = (id, el) => commit('schedule', { id }, requestId(el));
actions.repeat = (id) => {
  const day = data('schedules').find((x) => x.invoice_id === id).next_day;
  return commit('repeat', { id, day }, id + day, (r) => go('editor/' + r.id));
};
actions.pay = (token) => {
  let [type, id] = token.split('/'),
    x = findRow(type === 'invoice' ? 'invoices' : 'bills', id);
  dialog(
    'Betalning via företagskonto',
    formBox(
      'pay',
      field('day', 'Betaldatum', today(), 'date') +
        amount('amount', 'Belopp i kronor', (x.total - x.paid) / 100),
      'Bokför betalning',
      token,
    ),
  );
};
forms.pay = (p, f) => {
  let [type, id] = f.dataset.id.split('/');
  return commit('pay', { ...p, id, type, amount: ore(p.amount) }, requestId(f));
};
const invoiceFilename = (x) => documentName(x) + '-' + String(x.number || (x.is_test ? 'TEST' : 'UTKAST')).replace(/[^\w.-]/g, '_') + (x.textRevision ? '-R' + x.textRevision : '');
const documentName = (x) => ({ invoice: 'Faktura', quote: 'Offert', credit: 'Kreditfaktura' })[x.kind];
actions.previewInvoice = async (id, el) => {
  if (el.form && !el.form.reportValidity()) return;
  const source = el.form ? readInvoice(el.form) : findRow('invoices', id);
  if (!source || (source.status && source.status !== 'draft')) throw Error('Välj ett utkast.');
  showInvoicePdf(await draftPdf(source), { ...source, seller: company(), customer: findRow('contacts', source.customer_id), number: null });
};
async function draftPdf({kind,is_test,day,due,service_day,memo,customer_id,lines,total}) {
  const result=await edge('invoice-preview',{draft:{kind,is_test,day,due,service_day,memo,customer_id,lines,total}});
  const blob=pdfBlob(result.pdf);
  if (await blob.slice(0,5).text()!=='%PDF-') throw Error('Förhandsgranskningen misslyckades.');
  return blob;
};
const pdfBlob = pdf => new Blob([Uint8Array.from(atob(pdf), c => c.charCodeAt(0))], {type:'application/pdf'});
function showInvoicePdf(blob, copy) {
  const url = URL.createObjectURL(blob);
  const name = invoiceFilename(copy) + '.pdf', draft = !copy.number;
  const preview = navigator.pdfViewerEnabled
    ? `<iframe class="invoice-preview" title="${draft ? 'Utkast' : 'Faktura'} som PDF" src="${url}"></iframe>`
    : `<div class="invoice-preview"><p>Webbläsaren kan inte visa PDF direkt. Ladda ner filen för att se sidindelningen.</p>
        ${invoicePaper(copy)}</div>`;
  dialog('Förhandsgranska PDF',
    `<div class="row spread"><strong>${copy.is_test ? 'TEST · Ej för betalning' : draft ? 'UTKAST · Ej utfärdat' : esc(name)}</strong>
      <a class="button" href="${url}" download="${esc(name)}">${icon('Download')}${draft ? 'Ladda ner utkast' : 'Ladda ner PDF'}</a></div>
      ${preview}`);
  const modal = $('#modal');
  modal.addEventListener('close', () => {
    modal.querySelector('.invoice-preview')?.remove();
    URL.revokeObjectURL(url);
  }, { once: true });
}
async function issuedPdf(id, preview) {
  const x = findRow('invoices', id);
  if (!x || x.status === 'draft') throw Error('Välj ett utfärdat dokument.');
  const copy = invoiceCopy(x), textRevision = copy.textRevision || 0;
  // Retry a failed archive on download without going through issuance again.
  if (!preview && !data('documents').some(d=>d.invoice_id===id && d.category==='invoice'))
    await edge('invoice-pdf',{id});
  const result = await edge('invoice-pdf', { id, textRevision });
  if (!result.pdf || result.textRevision !== textRevision) throw Error('Kunde inte bekräfta PDF-versionen. Ladda om fakturan.');
  const blob = pdfBlob(result.pdf);
  if (await blob.slice(0, 5).text() !== '%PDF-') throw Error('Dokumentet är inte en giltig PDF.');
  if (preview) showInvoicePdf(blob, copy);
  else downloadInvoice(blob, invoiceFilename(copy));
}
actions.pdf = id => issuedPdf(id, false);
actions.issuedPreview = id => issuedPdf(id, true);
actions.originalPdf = async (id) => {
  const x = findRow('invoices', id);
  if (!x || x.status === 'draft') throw Error('Välj ett utfärdat dokument.');
  const { url } = await edge('invoice-pdf', { id });
  const response = await fetch(url, {
    signal: AbortSignal.any([S.controller.signal, S.busy.signal]),
    cache: 'no-store',
  });
  if (!response.ok) throw Error('Kunde inte hämta PDF-filen. Försök igen.');
  const blob = await response.blob();
  if (await blob.slice(0, 5).text() !== '%PDF-') throw Error('Dokumentet är inte en giltig PDF.');
  downloadInvoice(blob, invoiceFilename(x) + '-Original');
};
function downloadInvoice(blob, name, extension='.pdf') {
  const link = document.createElement('a');
  link.download = name + extension;
  link.href = URL.createObjectURL(blob);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
const numberTag='[fakturanummer]';
actions.composeDraft = async id => {
  const x=findRow('invoices',id), w=S.w;
  if (!checkIssue(x)) return;
  const {from,copySelf}=await edge('invoice-sender');
  if (S.w===w && S.param===id) composeInvoice({...x,number:numberTag,paid:0,seller:company()},'email',from,copySelf);
};
function composeInvoice(i, kind, from, copySelf=false) {
  const preparing=i.status==='draft';
  const name = documentName(i), remind = kind === 'remind';
  const subject = (remind ? 'Påminnelse · ' : '') + name + ' ' + i.number + ' från ' + i.seller.name;
  const intro = remind ? 'Här kommer en påminnelse om faktura ' + i.number + '.' :
    'Här kommer ' + name.toLowerCase() + ' ' + i.number + ' från ' + i.seller.name + ' som PDF.';
  const amount = i.kind === 'quote' ? 'Offertbelopp ' + money(i.total) + '. Giltig till ' + i.due + '.' :
    i.kind === 'credit' ? 'Krediterat belopp ' + money(i.total) + '.' :
    i.status === 'credited' ? 'Fakturan är krediterad.' : i.total <= i.paid ? 'Fakturan är betald.' :
    'Att betala ' + money(i.total-i.paid) + '. Förfallodatum ' + i.due + '.';
  const text = ['Hej!',intro + (i.textRevision ? ' Fakturatexten är rättad. Fakturanummer och belopp är oförändrade.' : ''),
    amount, 'Med vänliga hälsningar\n' + i.seller.name].join('\n\n');
  const label = preparing ? 'Utfärda och skicka' : remind ? 'Skicka påminnelse' : 'Skicka ' + name.toLowerCase();
  dialog(preparing ? 'Förbered e-post' : label,formBox('sendInvoice',
    (preparing ? '<p data-issue-note>Fakturan är fortfarande ett utkast. När du utfärdar den ersätts [fakturanummer] med det nya numret och uppgifterna låses.</p>' : '') +
    '<div class="mail-from"><span>Från</span><strong>' + esc(from || 'Avsändare saknas för företaget') + '</strong></div>' +
    (copySelf?'<small>En dold kopia går till avsändaradressen om den inte redan finns bland mottagarna.</small>':'')+
    field('to','Till',i.customer.email || '','email','required maxlength="254" autocomplete="off"') +
    '<small>Adressen gäller bara detta mejl. Kundregistret ändras inte.</small>' +
    field('cc','Kopia (valfritt)','','email','multiple placeholder="Separera flera adresser med komma"') +
    field('subject','Ämne',subject,'text','required maxlength="180"') +
    '<label>Meddelande<textarea name="text" rows="9" required maxlength="6000">'+esc(text)+'</textarea></label>' +
    '<div class="mail-file">' + row('<b data-file-name>'+ (preparing ? 'Faktura · förhandsgranskning' : esc(invoiceFilename(i))+'.pdf') +'</b>',
      btn('mailAttachment','Visa PDF',i.id,'quiet','Eye')) + '<div data-mail-preview hidden></div></div>' +
    '<div class="row spread">'+btn('copyMail','Kopiera mejltext','','quiet') +
      (from ? submit(label,'Mail') : '<small>Anslut ett e-postkonto för att skicka.</small>') + '</div>',null,i.id));
  const form=$('#modal form');
  if (preparing) form.dataset.draftRevision=String(i.revision);
  form.dataset.kind=kind;
  form.dataset.from=from||'';
  form.dataset.copySelf=String(copySelf);
  form.dataset.revision=String(i.textRevision||0);
  form.dataset.workspace=S.w;
  form.elements.to.focus();
}
for (const kind of ['email','remind']) {
  actions[kind] = async id => {
    const w=S.w, current=invoiceCopy(findRow('invoices',id));
    const {from,copySelf}=await edge('invoice-sender');
    if (w===S.w && S.param===id) composeInvoice(current,kind,from,copySelf);
  };
}
actions.copyMail = async (_,el) => {
  await navigator.clipboard.writeText(el.form.elements.text.value);
  el.textContent='Kopierad';
};
actions.mailAttachment = async (id,el) => {
  const f=el.form, target=$('[data-mail-preview]',f);
  if (!target.hasChildNodes()) {
    let blob;
    if (f.dataset.draftRevision) {
      const x=findRow('invoices',id);
      if (!x?.ready_to_issue || x.revision!==Number(f.dataset.draftRevision)) throw Error('Öppna utkastet på nytt.');
      blob=await draftPdf(x);
    } else {
      const result=await edge('invoice-pdf',{id,textRevision:Number(f.dataset.revision)});
      if (!result.pdf || result.textRevision!==Number(f.dataset.revision)) throw Error('Ladda om fakturan och försök igen.');
      blob=pdfBlob(result.pdf);
    }
    if (!f.isConnected || S.w!==f.dataset.workspace || !$('#modal').open) return;
    const url=URL.createObjectURL(blob);
    $('#modal').addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    target.innerHTML=(navigator.pdfViewerEnabled ? '<iframe title="Bifogad PDF" src="'+url+'"></iframe>' : '')+
      '<a href="'+url+'" target="_blank" rel="noopener">Öppna PDF i ny flik</a>';
  }
  target.hidden=!target.hidden;
  el.textContent=target.hidden?'Visa PDF':'Dölj PDF';
};
forms.sendInvoice = async (message,f) => {
  if (f.dataset.workspace!==S.w || !write()) throw Error('Öppna fakturan på nytt.');
  const id=f.dataset.id, kind=f.dataset.kind, textRevision=Number(f.dataset.revision);
  if (f.dataset.draftRevision) {
    const x=findRow('invoices',id);
    if (!x?.ready_to_issue || x.revision!==Number(f.dataset.draftRevision) || !f.dataset.from)
      throw Error('Öppna utkastet på nytt.');
    const cc=message.cc.trim() ? message.cc.split(',') : [];
    const recipients=[message.to,...cc].map(a=>a.trim().toLowerCase());
    if (cc.length>5 || new Set(recipients).size!==recipients.length ||
        recipients.some(a=>a.length>254 || !/^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(a)))
      throw Error('Ange en giltig mottagare och högst fem unika kopiemottagare.');
    if (!message.subject.trim() || !message.text.trim() || /[\x00-\x1f\x7f]/.test(message.subject) || /\x00/.test(message.text))
      throw Error('Kontrollera ämne och meddelande.');
    const w=S.w, {from,copySelf}=await edge('invoice-sender');
    if (w!==S.w || !f.isConnected || !$('#modal').open) return;
    if (from!==f.dataset.from || String(!!copySelf)!==f.dataset.copySelf) throw Error('E-postinställningarna har ändrats. Öppna mejlet på nytt.');
    const issued=await finalizeDraft(x,'email',f);
    if (!issued || !f.isConnected || !$('#modal').open) return;
    for (const key of ['subject','text']) {
      message[key]=message[key].replaceAll(numberTag,issued.number);
      f.elements[key].value=message[key];
    }
    delete f.dataset.draftRevision;
    delete f.dataset.key;
    $('[data-issue-note]',f).textContent='Faktura '+issued.number+' är utfärdad. Kontrollera historiken om leveransen är oklar.';
    $('[data-file-name]',f).textContent=invoiceFilename(issued)+'.pdf';
    const target=$('[data-mail-preview]',f);
    target.replaceChildren();
    target.hidden=true;
    $('[data-do=mailAttachment]',f).textContent='Visa PDF';
    $('button[type=submit]',f).textContent='Skicka faktura';
    $('#modal-title').textContent='Skicka faktura';
  }
  const {sent,oneSent}=await edge('send-email',{id,kind,textRevision,message,from:f.dataset.from,
    copySelf:f.dataset.copySelf==='true'},requestId(f)).catch(async error=>{
    if (S.w===f.dataset.workspace) {
      try { await refresh(); if (S.w===f.dataset.workspace) render(); } catch { /* keep the original delivery error */ }
    }
    throw error;
  });
  if (!sent) throw Error('Utskicket kunde inte bekräftas. Kontrollera historiken.');
  if (S.w!==f.dataset.workspace) return;
  try {
    await refresh();
  } catch {
    if (S.w===f.dataset.workspace) {
      $('#modal').close();
      notify('E-postservern tog emot mejlet. Ladda om för att uppdatera historiken.',true);
    }
    return;
  }
  if (S.w!==f.dataset.workspace) return;
  $('#modal').close();
  render();
  notify('E-postservern tog emot mejlet till ' + message.to + '.' +
    (oneSent===true?' Kopia sparad i Skickat på one.com.':oneSent===false?
      ' Kopian i Skickat kunde inte bekräftas. Skicka inte om mejlet.':''),oneSent===false);
};
