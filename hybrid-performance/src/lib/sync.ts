// Sincronização opcional IndexedDB ⇄ Supabase (PostgreSQL + RLS).
// O app funciona 100% offline sem isto. Somente a URL do projeto e a chave "anon" (pública) são usadas
// no frontend; a segurança vem das políticas de Row Level Security definidas em supabase/schema.sql.
import type { SupabaseClient, Session } from '@supabase/supabase-js';
import { db, DATA_TABLES, getMeta, setMeta } from '../db/db';

export interface SyncConfig { url: string; anonKey: string }
export interface SyncState { status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; lastSyncAt: number | null; message?: string }

let client: SupabaseClient | null = null;
let clientKey = '';
let state: SyncState = { status: 'off', lastSyncAt: null };
const listeners = new Set<(s: SyncState) => void>();
const emit = (s: Partial<SyncState>) => { state = { ...state, ...s }; listeners.forEach((l) => l(state)); };
export const onSyncState = (fn: (s: SyncState) => void) => { listeners.add(fn); fn(state); return () => listeners.delete(fn); };

export async function getConfig(): Promise<SyncConfig | null> {
  const env = { url: import.meta.env.VITE_SUPABASE_URL as string | undefined, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined };
  const saved = await getMeta<SyncConfig | null>('supabase', null);
  if (saved?.url && saved.anonKey) return saved;
  if (env.url && env.anonKey) return { url: env.url, anonKey: env.anonKey };
  return null;
}
export async function saveConfig(cfg: SyncConfig | null) {
  if (cfg && /service_role/i.test(atobSafe(cfg.anonKey.split('.')[1] ?? ''))) throw new Error('Esta é uma chave service_role. Use somente a chave anon/public.');
  await setMeta('supabase', cfg);
  client = null;
}
function atobSafe(s: string) { try { return atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; } }

export async function getClient(): Promise<SupabaseClient | null> {
  const cfg = await getConfig();
  if (!cfg) return null;
  const key = cfg.url + cfg.anonKey;
  if (!client || clientKey !== key) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    clientKey = key;
  }
  return client;
}

export async function getSession(): Promise<Session | null> {
  const c = await getClient();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session;
}
export async function signIn(email: string, password: string) {
  const c = await getClient(); if (!c) throw new Error('Configure o Supabase primeiro.');
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}
export async function signUp(email: string, password: string) {
  const c = await getClient(); if (!c) throw new Error('Configure o Supabase primeiro.');
  const { error } = await c.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
}
export async function signOut() { const c = await getClient(); await c?.auth.signOut(); emit({ status: 'off' }); }

function dataUrlToBlob(dataUrl: string) {
  const [head, b64] = dataUrl.split(',');
  const mime = head.match(/data:(.*?);/)?.[1] ?? 'image/jpeg';
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });

let running = false;
export async function syncNow(): Promise<void> {
  if (running) return;
  const c = await getClient();
  if (!c) { emit({ status: 'off' }); return; }
  if (!navigator.onLine) { emit({ status: 'offline', message: 'Sem conexão — os dados ficam salvos no aparelho e serão enviados depois.' }); return; }
  const session = await getSession();
  if (!session) { emit({ status: 'off', message: 'Entre na sua conta para sincronizar.' }); return; }
  running = true;
  emit({ status: 'syncing', message: undefined });
  const userId = session.user.id;
  try {
    // PUSH
    for (const t of DATA_TABLES) {
      const pending = await db.table(t).where('sync').equals(0).toArray();
      for (let i = 0; i < pending.length; i += 200) {
        const chunk = pending.slice(i, i + 200);
        const rows = [];
        for (const r of chunk) {
          let data = { ...r };
          if (t === 'photos' && typeof r.dataUrl === 'string' && r.dataUrl.startsWith('data:')) {
            const path = `${userId}/${r.id}.jpg`;
            const up = await c.storage.from('photos').upload(path, dataUrlToBlob(r.dataUrl), { upsert: true, contentType: 'image/jpeg' });
            if (up.error) throw up.error;
            data = { ...r, dataUrl: `storage:${path}` };
          }
          delete (data as { sync?: number }).sync;
          rows.push({ id: r.id, user_id: userId, tbl: t, data, deleted: false, updated_at: r.updatedAt });
        }
        const { error } = await c.from('records').upsert(rows, { onConflict: 'user_id,tbl,id' });
        if (error) throw error;
        await db.transaction('rw', db.table(t), async () => {
          for (const r of chunk) {
            const cur = await db.table(t).get(r.id);
            if (cur && cur.updatedAt === r.updatedAt) await db.table(t).update(r.id, { sync: 1 });
          }
        });
      }
    }
    const tombs = await db.tombstones.toArray();
    if (tombs.length) {
      const { error } = await c.from('records').upsert(
        tombs.map((x) => ({ id: x.id, user_id: userId, tbl: x.table, data: null, deleted: true, updated_at: x.deletedAt })),
        { onConflict: 'user_id,tbl,id' });
      if (error) throw error;
      const photoTombs = tombs.filter((x) => x.table === 'photos').map((x) => `${userId}/${x.id}.jpg`);
      if (photoTombs.length) await c.storage.from('photos').remove(photoTombs);
      await db.tombstones.bulkDelete(tombs.map((x) => x.id));
    }
    // PULL
    const since = await getMeta<string>('lastPull', '1970-01-01T00:00:00Z');
    let maxSeen = since;
    let from = 0;
    for (;;) {
      const { data, error } = await c.from('records').select('*').gt('server_updated_at', since).order('server_updated_at').range(from, from + 499);
      if (error) throw error;
      for (const row of data ?? []) {
        if (!(DATA_TABLES as readonly string[]).includes(row.tbl)) continue;
        const table = db.table(row.tbl);
        const local = await table.get(row.id);
        if (row.deleted) { if (local && local.updatedAt <= row.updated_at) await table.delete(row.id); }
        else if (!local || local.updatedAt < row.updated_at) {
          const rec = { ...row.data, sync: 1 };
          if (row.tbl === 'photos' && typeof rec.dataUrl === 'string' && rec.dataUrl.startsWith('storage:')) {
            const dl = await c.storage.from('photos').download(rec.dataUrl.slice(8));
            if (dl.data) rec.dataUrl = await blobToDataUrl(dl.data);
          }
          await table.put(rec);
        }
        if (row.server_updated_at > maxSeen) maxSeen = row.server_updated_at;
      }
      if (!data || data.length < 500) break;
      from += 500;
    }
    await setMeta('lastPull', maxSeen);
    const now = Date.now();
    await setMeta('lastSyncAt', now);
    emit({ status: 'idle', lastSyncAt: now, message: undefined });
  } catch (e) {
    emit({ status: 'error', message: 'Falha na sincronização: ' + ((e as Error).message ?? String(e)) + '. Os dados continuam salvos no aparelho.' });
  } finally {
    running = false;
  }
}

export async function initSync() {
  const cfg = await getConfig();
  if (!cfg) { emit({ status: 'off' }); return; }
  emit({ lastSyncAt: await getMeta<number | null>('lastSyncAt', null) });
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => emit({ status: 'offline' }));
  void syncNow();
  setInterval(() => void syncNow(), 5 * 60 * 1000);
}
