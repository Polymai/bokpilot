'use strict';
const config = window.__POLYMAI_SUPABASE_CONFIG__,
  stripeConfig = window.__POLYMAI_STRIPE_CONFIG__;
window.__DATA__ = Object.freeze({ supabase: config, stripe: stripeConfig });
const db =
  config?.url &&
  config.anonKey &&
  window.supabase?.createClient(config.url, config.anonKey, {
    db: { schema: config.schema },
    auth: {
      storageKey: config.authStorageKey,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
async function unwrap(q) {
  const { error, data } = await q;
  if (error) throw error;
  return data;
}
async function allRows(name, scope = true) {
  const rows = [],
    w = S.w,
    signal = S.controller.signal;
  for (let i = 0; ; i += 500) {
    let q = db
      .from(name)
      .select('*')
      .order('id')
      .range(i, i + 499);
    if (scope) q = q.eq('workspace_id', w);
    let batch = await unwrap(q.abortSignal(AbortSignal.any([signal, AbortSignal.timeout(25000)])));
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
async function saveRow(table, row, id, conflict) {
  const values = { ...row, workspace_id: S.w };
  const q = db.from(table);
  return unwrap(
    (id
      ? q.update(values).eq('workspace_id', S.w).eq('id', id)
      : conflict
        ? q.upsert(values, { onConflict: conflict })
        : q.insert(values)
    )
      .select()
      .single(),
  );
}
