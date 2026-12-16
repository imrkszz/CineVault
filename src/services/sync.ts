import { db, resolveLwwConflict } from '../db/dexie';
import type { MediaItem, SyncState } from '../types/media';
import { getFallbackPalette } from '../utils/colorPalette';
import { getSupabaseClient } from './supabase';

interface SupabaseMediaRow {
  id: string;
  user_id: string;
  external_id: string;
  source: MediaItem['source'];
  category: MediaItem['category'];
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  palette: [string, string] | null;
  synopsis: string;
  genres: string[] | null;
  status: MediaItem['status'];
  rating: number | null;
  tags: string[] | null;
  review: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

type SyncListener = (state: SyncState) => void;

const META_LAST_SYNC_KEY = 'supabase_last_synced_at';
const listeners = new Set<SyncListener>();
let syncDebounceTimer: number | null = null;
let syncInFlight = false;

let currentState: SyncState = {
  status: 'idle',
  lastSyncedAt: null,
  userEmail: null,
  errorMessage: null,
};

function emit(patch: Partial<SyncState>) {
  currentState = { ...currentState, ...patch };
  listeners.forEach((fn) => fn(currentState));
}

export function getSyncState(): SyncState {
  return currentState;
}

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => listeners.delete(listener);
}

function toSupabaseRow(item: MediaItem, userId: string): SupabaseMediaRow {
  return {
    id: item.id,
    user_id: userId,
    external_id: item.externalId,
    source: item.source,
    category: item.category,
    title: item.title,
    original_title: item.originalTitle ?? null,
    year: item.year,
    poster_url: item.posterUrl,
    palette: item.palette,
    synopsis: item.synopsis,
    genres: item.genres,
    status: item.status,
    rating: item.rating,
    tags: item.tags,
    review: item.review,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
    deleted_at: item.deletedAt,
  };
}

function fromSupabaseRow(row: SupabaseMediaRow): MediaItem {
  return {
    id: row.id,
    externalId: row.external_id,
    source: row.source,
    category: row.category,
    title: row.title,
    originalTitle: row.original_title ?? undefined,
    year: row.year,
    posterUrl: row.poster_url,
    palette:
      Array.isArray(row.palette) && row.palette.length === 2
        ? [row.palette[0], row.palette[1]]
        : getFallbackPalette(row.title),
    synopsis: row.synopsis ?? '',
    genres: Array.isArray(row.genres) ? row.genres : [],
    status: row.status,
    rating: row.rating !== null ? Number(row.rating) : null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    review: row.review ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncPending: 0,
  };
}

export async function refreshAuthUser(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) {
    emit({ userEmail: null, status: 'idle', errorMessage: null });
    return null;
  }

  try {
    const { data } = await client.auth.getUser();
    const email = data.user?.email ?? null;
    const lastMeta = await db.appMeta.get(META_LAST_SYNC_KEY);
    emit({
      userEmail: email,
      lastSyncedAt: lastMeta?.value ?? null,
    });
    return email;
  } catch {
    return null;
  }
}

export async function signInWithPassword(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Configure a URL e a chave Anon do Supabase primeiro.');
  const { error, data } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  emit({ userEmail: data.user?.email ?? email, errorMessage: null });
  void syncNow();
  return data;
}

export async function signUpWithPassword(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Configure a URL e a chave Anon do Supabase primeiro.');
  const { error, data } = await client.auth.signUp({ email, password });
  if (error) throw error;
  if (data.session?.user?.email) {
    emit({ userEmail: data.session.user.email, errorMessage: null });
    void syncNow();
  }
  return data;
}

export async function signInWithMagicLink(email: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error('Configure a URL e a chave Anon do Supabase primeiro.');
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo:
        typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) throw error;
}

export async function signOutSupabase() {
  const client = getSupabaseClient();
  if (client) {
    await client.auth.signOut();
  }
  emit({ userEmail: null, status: 'idle', errorMessage: null });
}

export function scheduleBackgroundSync() {
  if (typeof window === 'undefined') return;
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
  }
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    void syncNow();
  }, 1500);
}

export async function syncNow(): Promise<void> {
  if (syncInFlight) return;
  const client = getSupabaseClient();
  if (!client) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emit({ status: 'offline' });
    return;
  }

  syncInFlight = true;
  try {
    const { data: userData } = await client.auth.getUser();
    const user = userData.user;
    if (!user) {
      emit({ userEmail: null, status: 'idle' });
      return;
    }

    emit({ status: 'syncing', userEmail: user.email ?? null, errorMessage: null });

    // 1. Push pending local mutations (LWW via upsert on UUID)
    const pendingItems = await db.mediaItems
      .where('syncPending')
      .equals(1)
      .toArray();

    if (pendingItems.length > 0) {
      const rows = pendingItems.map((item) => toSupabaseRow(item, user.id));
      const { error: pushError } = await client
        .from('media_items')
        .upsert(rows, { onConflict: 'id' });
      if (pushError) throw pushError;

      await db.transaction('rw', db.mediaItems, async () => {
        for (const item of pendingItems) {
          const latest = await db.mediaItems.get(item.id);
          if (latest && latest.updatedAt === item.updatedAt) {
            await db.mediaItems.update(item.id, { syncPending: 0 });
          }
        }
      });
    }

    // 2. Pull remote updates since cursor
    const meta = await db.appMeta.get(META_LAST_SYNC_KEY);
    let query = client
      .from('media_items')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: true });

    if (meta?.value) {
      query = query.gt('updated_at', meta.value);
    }

    const { data: remoteRows, error: pullError } = await query;
    if (pullError) throw pullError;

    let newestCursor = meta?.value ?? new Date(0).toISOString();

    if (remoteRows && remoteRows.length > 0) {
      await db.transaction('rw', db.mediaItems, async () => {
        for (const rawRow of remoteRows as SupabaseMediaRow[]) {
          const remoteItem = fromSupabaseRow(rawRow);
          if (remoteItem.updatedAt > newestCursor) {
            newestCursor = remoteItem.updatedAt;
          }
          const localItem = await db.mediaItems.get(remoteItem.id);
          const resolved = resolveLwwConflict(localItem, remoteItem);
          await db.mediaItems.put(resolved);
        }
      });
    }

    const syncedAt = new Date().toISOString();
    const cursorToStore =
      newestCursor > (meta?.value ?? '') ? newestCursor : syncedAt;
    await db.appMeta.put({ key: META_LAST_SYNC_KEY, value: cursorToStore });

    emit({
      status: 'synced',
      lastSyncedAt: syncedAt,
      userEmail: user.email ?? null,
      errorMessage: null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Falha ao sincronizar com Supabase.';
    emit({ status: 'error', errorMessage: message });
  } finally {
    syncInFlight = false;
  }
}
