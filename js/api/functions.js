const bucket = 'app-725_bokpilot_private';
// Parse complete SSE events, including UTF-8 characters split across network chunks.
async function readChatEvents(stream,progress){
  const reader=stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      buffer+=value;
      const events=buffer.split(/\r?\n\r?\n/);
      buffer=events.pop();
      for(const event of events){
        if(!event.startsWith('data: '))continue;
        const message=JSON.parse(event.slice(6));
        if(message.error)throw Error(message.error);
        if(message.result)return message.result;
        if(message.step)progress(message.step);
      }
    }
    throw Error('Anslutningen bröts innan svaret kom fram. Försök igen.');
  }finally{await reader.cancel().catch(()=>{});}
}
async function edge(action, payload = {}, key = crypto.randomUUID(),progress) {
  const signal = AbortSignal.any([
    S.controller.signal,
    AbortSignal.timeout(85000),
    ...(S.busy ? [S.busy.signal] : []),
  ]);
  const result = await fetch(
    ([
      'create-checkout-session',
      'create-billing-portal',
      'reconcile-checkout',
      'create-connect-onboarding',
    ].includes(action)
      ? stripeConfig.functionsBaseUrl
      : config.functionsBaseUrl) +
      '/' +
      stripeConfig.apiFunctionName,
    {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(progress?{Accept:'text/event-stream'}:{}),
        apikey: config.anonKey,
        Authorization: 'Bearer ' + S.session.access_token,
      },
      body: JSON.stringify({ action, workspace_id: S.w, key, ...payload }),
    },
  );
  if(progress && result.ok && result.headers.get('content-type')?.startsWith('text/event-stream'))
    return readChatEvents(result.body,progress);
  const body = await result.json();
  if (!result.ok) throw Error(body.error || 'Tjänsten kunde inte slutföra åtgärden.');
  return body;
}
async function redirect(action, body = {}) {
  const { url } = await edge(action, body);
  if (!/^https:\/\/(checkout|billing|connect)\.stripe\.com\//.test(url)) throw Error('Ogiltig omdirigering.');
  S.leaving = true;
  location.assign(url);
}
