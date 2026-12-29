// The company's active ledger is authoritative. The reference lists never replace it.
function importedChart(){
  return data('years').filter(y=>y.year<=S.year && y.sie_chart).sort((a,b)=>b.year-a.year)[0]?.sie_chart||{};
}
function catalogRows(scope='all'){
  const active=new Map(data('accounts').map(a=>[a.code,a]));
  const imported=importedChart(), k2=profileYear()?.reporting_framework==='k2';
  const codes=scope==='active'?[...active.keys()]:scope==='sie'?Object.keys(imported):
    scope==='bas'?Object.keys(bas2026):[...new Set([...active.keys(),...Object.keys(imported),...Object.keys(bas2026)])];
  return codes.sort().map(code=>{
    const account=active.get(code), names=bas2026[code]||[], source=imported[code];
    const label=account?.name||source||names[0];
    const alternatives=[...new Set([source,...names])].filter(s=>s && s!==label);
    return {code,label,account,source,names,alternatives,blocked:k2 && basNonK2.has(code)};
  });
}
function catalogSearch(scope='active',filter=''){
  return '<div class="catalog-search" data-filter="'+filter+'" data-scope="'+scope+'">'+
    '<input type="search" aria-label="Sök på kontonummer eller namn" placeholder="Sök på nummer eller namn" data-input="findAccount" autocomplete="off">'+
    '<div class="catalog-results">'+catalogResults(scope,'',filter,0)+'</div></div>';
}
function catalogResults(scope,query,filter,page){
  const words=query.trim().toLocaleLowerCase('sv').split(/\s+/);
  const items=catalogRows(scope).filter(a=>(!filter || filter.includes(a.code[0])) &&
    words.every(w=>[a.code,a.label,...a.alternatives].join(' ').toLocaleLowerCase('sv').includes(w)));
  const inline=scope==='all', size=inline?5:15;
  if(!items.length)return empty('Inga konton hittades.');
  return '<div class="catalog-count" role="status">'+items.length+(items.length===1?' konto':' konton')+'</div>'+
    items.slice(page*size,(page+1)*size).map(a=>{
      const note=basNonK2.has(a.code)?' · Ej för K2':'';
      const other=a.alternatives.length?' · Även '+a.alternatives.map(esc).join(' / '):'';
      const source=a.account?'Aktivt'+(a.account.vat_code?' · Momskod '+esc(a.account.vat_code):''):a.source?'Från SIE':'BAS 2026';
      const addName=a.names.length>1 && !a.source;
      const controls=!book()?'':a.account?(inline?btn('useAccount','Välj',a.code,'quiet'):icon('Check')):
        a.blocked?badge('Ej för K2'):addName?a.names.map((n,i)=>btn('useAccount','Lägg till '+n,a.code+'/'+i,'quiet')).join(''):
        btn('useAccount',inline?'Lägg till och välj':'Lägg till',a.code,'quiet','Plus');
      return '<div class="catalog-line"><b>'+a.code+'</b><span>'+esc(a.label)+'<small>'+source+note+other+'</small></span><div>'+controls+'</div></div>';
    }).join('')+(items.length>size?row(page?btn('accountPage','Föregående',page-1,'quiet','ArrowLeft'):'',
      '<small>'+(page+1)+' / '+Math.ceil(items.length/size)+'</small>',(page+1)*size<items.length?btn('accountPage','Nästa',page+1,'quiet','ArrowRight'):''):'');
}
function updateCatalog(root,page=0){
  $('.catalog-results',root).innerHTML=catalogResults(root.dataset.scope,$('input',root).value,root.dataset.filter,page);
}
inputs.findAccount=el=>updateCatalog(el.closest('.catalog-search'));
actions.accountPage=(page,el)=>updateCatalog(el.closest('.catalog-search'),+page);
function accountFinder(filter){
  return '<details class="account-finder" data-filter="'+filter+'"><summary>Sök i hela kontoplanen</summary></details>';
}
document.addEventListener('toggle',e=>{
  if(e.target.matches?.('details.account-finder[open]') && !$('.catalog-search',e.target)){
    e.target.insertAdjacentHTML('beforeend',catalogSearch('all',e.target.dataset.filter));
    $('input',e.target).focus();
  }
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.matches('[data-input=findAccount]'))e.preventDefault();
});
actions.useAccount=async(id,el)=>{
  const [code,index]=id.split('/'), root=el.closest('.catalog-search'), w=S.w, year=S.year;
  const item=catalogRows().find(a=>a.code===code);
  if(!book() || !item || (item.blocked && !item.account))throw Error('Kontot kan inte läggas till.');
  const name=index===undefined?item.label:item.names[+index];
  if(!item.account){
    await finance('account',{code,name,vat_code:''},requestId(el));
    if(w!==S.w)return;
    const accounts=await allRows('accounts');
    if(w!==S.w || year!==S.year)return;
    S.data.accounts=accounts;
  }
  if(!root.isConnected)return;
  const finder=root.closest('.account-finder');
  if(finder){
    const selectEl=$('select[name=account]',finder.closest('.entry')||finder.closest('form'));
    if(!Array.from(selectEl.options).some(o=>o.value===code))selectEl.add(new Option(code+' · '+name,code));
    selectEl.value=code;
    finder.open=false;
    selectEl.dispatchEvent(new Event('input',{bubbles:true}));
    selectEl.focus();
    if(selectEl.closest('.entry'))inputs.journal();
  }
  updateCatalog(root);
  if(!item.account)notify('Konto '+code+' har lagts till.');
};
views.accounts=()=>{
  const scope=['bas','sie'].includes(S.param)?S.param:'active';
  const tab=(id,t)=>link('accounts'+(id==='active'?'':'/'+id),t,'','button'+(scope===id?' primary':''));
  return panel('Företagets konton',row(tab('active','Aktiva'),tab('bas','BAS 2026'),
    Object.keys(importedChart()).length?tab('sie','Från SIE'):'')+catalogSearch(scope)+
    (scope==='bas'?'<small>Källa · <a href="https://www.bas.se/kontoplaner/" target="_blank" rel="noopener noreferrer">BAS-kontoplanen 2026</a></small>':''),
    book()?btn('account','Eget konto','','','Plus'):'');
};
