// Read-only evidence. Recompute proposals from today's bank state, never from a saved allocation.
function historyMatches(r,bank) {
  const available=bank.filter(b=>b.day.slice(0,4)>r.year && b.currency==='SEK' && b.amount>0);
  const candidates=r.sales.map(s=>{
    const direct=s.type==='Benifex Direkt';
    const min=direct?s.period+'-01':plusDays(s.due,-7),max=plusDays(s.due,direct?40:s.type==='Epassi'?35:10);
    const fits=b=>b.amount===s.gross-s.fee && b.day>=min && b.day<=max;
    return [
      ...r.bank.credits.filter(b=>fits(b)&&b.kind===(direct?'direct':'bg')),
      ...available.filter(b=>fits(b)&&(direct?/benif/i:/^(bg\b|bankgiro)|epassi|benif/i).test(b.reference)),
    ];
  });
  return r.sales.map((s,i)=>{
    const group=candidates[i], b=group[0];
    const unique=group.length===1 && candidates.filter(list=>list.includes(b)).length===1;
    const valid=unique && !b.dismissed && !b.allocated;
    return {...s,bank:valid?b:null,
      state:!group.length?'Insättning saknas':!unique?'Flera möjligheter':b.allocated?'Redan helt eller delvis matchad':b.dismissed?'Avvisad':b.id?'Förslag':'I kontoutdraget'};
  });
}
function storedHistory() {
  if(!book())return [];
  return data('history_reviews').filter(h=>h.workspace_id===S.w && h.report?.version===1)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
actions.historyBank=id=>{
  const b=findRow('bank_rows',id);
  if(!b || !book())return;
  const w=S.w;S.year=Number(b.day.slice(0,4));S.month='';
  return refresh().then(()=>{if(w===S.w && findRow('bank_rows',id))go('bank/'+id);});
};
