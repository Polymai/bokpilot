const bucket = 'app-725_bokpilot_private';
async function edge(action, payload = {}, key = crypto.randomUUID()) {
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
        apikey: config.anonKey,
        Authorization: 'Bearer ' + S.session.access_token,
      },
      body: JSON.stringify({ action, workspace_id: S.w, key, ...payload }),
    },
  );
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
