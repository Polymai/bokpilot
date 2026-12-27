async function hashBytes(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
const signed = async (path) => (await unwrap(db.storage.from(bucket).createSignedUrl(path, 300))).signedUrl;
async function upload(file, category) {
  const w = S.w;
  if (
    !['image/png', 'image/jpeg', ...(category === 'logo' ? [] : ['application/pdf'])].includes(file.type) ||
    file.size > 15000000 ||
    !file.size
  )
    throw Error('Välj en JPG, PNG eller PDF upp till 15 MB.');
  const checksum = await hashBytes(await file.arrayBuffer());
  let old = data('documents').find(
    (x) => x.checksum === checksum && x.category !== 'invoice' && category !== 'logo',
  );
  if (old) return old;
  // Stable object name lets an interrupted metadata write resume without replacing an original.
  const key = await hashBytes(new TextEncoder().encode([w, category, checksum].join('/')));
  const id = [
      key.slice(0, 8),
      key.slice(8, 12),
      key.slice(12, 16),
      key.slice(16, 20),
      key.slice(20, 32),
    ].join('-'),
    path = [w, category, id, id].join('/');
  const result = await db.storage.from(bucket).upload(path, file, { upsert: false });
  if (result.error) {
    if (!/duplicate|exists|409/i.test(result.error.message + ' ' + result.error.statusCode))
      throw result.error;
    const existing = await unwrap(db.storage.from(bucket).download(path));
    if ((await hashBytes(await existing.arrayBuffer())) !== checksum)
      throw Error('Kontrollsumman stämmer inte.');
  }
  if (w !== S.w) throw Error('Företaget ändrades.');
  if (category !== 'logo')
    await finance('upload', { id, path, category, name: file.name, checksum, mime: file.type }, id);
  return { id, path };
}
