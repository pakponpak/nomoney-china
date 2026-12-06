// Attachments: blobs live in IndexedDB on this device; when Supabase is set up they are also
// uploaded to Storage so the rest of the group can open them.

export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 1600;

// ---------- IndexedDB (one object store: id -> Blob) ----------
let dbp;
const db = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('sh-trip-files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('files', mode);
    const req = fn(t.objectStore('files'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = () => no(t.error);
  });
};
export const putBlob = (id, blob) => tx('readwrite', (s) => s.put(blob, id));
export const getBlob = (id) => tx('readonly', (s) => s.get(id)).catch(() => null);
export const delBlob = (id) => tx('readwrite', (s) => s.delete(id)).catch(() => {});

// ---------- images -> WebP ----------
// Safari cannot encode WebP from a canvas (it silently returns PNG), so fall back to JPEG there.
export async function toWebp(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const enc = (type) => new Promise((ok) => c.toBlob(ok, type, 0.82));
  const webp = await enc('image/webp');
  return webp?.type === 'image/webp' ? webp : enc('image/jpeg');
}

// Turns a picked file into { meta, blob }; throws a Thai message the UI can show as-is.
export async function prepare(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImg = file.type.startsWith('image/');
  if (!isPdf && !isImg) throw new Error(`“${file.name}” ไม่ใช่รูปหรือ PDF`);
  const blob = isImg ? await toWebp(file) : file;
  if (blob.size > MAX_BYTES) throw new Error(`“${file.name}” ใหญ่เกิน 10 MB`);
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'pdf';
  const base = file.name.replace(/\.[^.]+$/, '') || 'ไฟล์';
  const meta = { id: crypto.randomUUID(), name: `${base}.${ext}`, type: isPdf ? 'application/pdf' : blob.type, size: blob.size, url: '' };
  return { meta, blob };
}

// ---------- Supabase Storage (plain fetch) ----------
const BUCKET = 'trip-files';
// New Supabase keys (sb_publishable_…) are not JWTs and go only in `apikey`;
// legacy anon keys (eyJ…) are also sent as the Bearer token.
export const supabaseHeaders = (key) => (String(key).startsWith('eyJ') ? { apikey: key, Authorization: 'Bearer ' + key } : { apikey: key });
export async function upload(cfg, tripId, meta, blob) {
  const base = cfg.supabaseUrl.replace(/\/$/, '');
  const path = `${tripId}/${meta.id}.${meta.name.split('.').pop()}`;
  const r = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { ...supabaseHeaders(cfg.supabaseAnonKey), 'Content-Type': meta.type },
    body: blob
  });
  // already there (an earlier upload finished but its link wasn't saved): reuse it
  const dup = !r.ok && /Duplicate|already exists/i.test(await r.text().catch(() => ''));
  if (!r.ok && !dup) throw new Error('upload ' + r.status);
  return `${base}/storage/v1/object/public/${BUCKET}/${path}`;
}

// ---------- object URLs for display ----------
// shortcut: object URLs are never revoked; fine for a few dozen trip files, revoke on close if it grows to hundreds.
const urls = new Map();
export async function srcFor(meta) {
  if (!meta.id) return meta.url || ''; // bundled/linked photos have no stored blob, and no id to cache under
  if (urls.has(meta.id)) return urls.get(meta.id);
  const blob = await getBlob(meta.id);
  const u = blob ? URL.createObjectURL(blob) : meta.url || '';
  if (u) urls.set(meta.id, u);
  return u;
}

export const prettySize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
