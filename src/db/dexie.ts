import Dexie, { type Table } from 'dexie';
import type {
  AppMetaEntry,
  CineVaultExportPayload,
  CustomTag,
  DismissedRecommendation,
  MediaCategory,
  MediaItem,
  RecommendationItem,
  SearchPreviewItem,
  WatchStatus,
} from '../types/media';
import { getFallbackPalette } from '../utils/colorPalette';

export class CineVaultDB extends Dexie {
  mediaItems!: Table<MediaItem, string>;
  recommendations!: Table<RecommendationItem, string>;
  dismissedRecs!: Table<DismissedRecommendation, string>;
  customTags!: Table<CustomTag, string>;
  appMeta!: Table<AppMetaEntry, string>;

  constructor(name = 'CineVaultDB') {
    super(name);
    this.version(1).stores({
      mediaItems:
        'id, category, status, updatedAt, deletedAt, syncPending, [source+externalId]',
      recommendations: 'id, sourceItemId, createdAt, [source+externalId]',
      dismissedRecs: 'key, dismissedAt',
      customTags: 'name, createdAt',
      appMeta: 'key',
    });
  }
}

export const db = new CineVaultDB();

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback for older WebViews
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function addMediaFromPreview(
  preview: SearchPreviewItem,
  status: WatchStatus,
  palette?: [string, string],
  database: CineVaultDB = db
): Promise<MediaItem> {
  const now = new Date().toISOString();
  const existing = await database.mediaItems
    .where('[source+externalId]')
    .equals([preview.source, preview.externalId])
    .first();

  const resolvedPalette =
    palette ?? existing?.palette ?? getFallbackPalette(preview.title);
  const resolvedSynopsis =
    preview.shortSynopsis?.trim() || preview.rawSynopsis?.trim() || existing?.synopsis || '';

  if (existing) {
    const updated: MediaItem = {
      ...existing,
      category: preview.category,
      title: preview.title,
      originalTitle: preview.originalTitle ?? existing.originalTitle,
      year: preview.year ?? existing.year,
      posterUrl: preview.posterUrl ?? existing.posterUrl,
      palette: resolvedPalette,
      synopsis: resolvedSynopsis,
      genres: preview.genres.length > 0 ? preview.genres : existing.genres,
      status,
      deletedAt: null,
      updatedAt: now,
      syncPending: 1,
    };
    await database.mediaItems.put(updated);
    return updated;
  }

  const item: MediaItem = {
    id: generateId(),
    externalId: preview.externalId,
    source: preview.source,
    category: preview.category,
    title: preview.title,
    originalTitle: preview.originalTitle,
    year: preview.year,
    posterUrl: preview.posterUrl,
    palette: resolvedPalette,
    synopsis: resolvedSynopsis,
    genres: preview.genres,
    status,
    rating: null,
    tags: [],
    review: '',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncPending: 1,
  };

  await database.mediaItems.add(item);
  return item;
}

export async function updateMediaDetails(
  id: string,
  patch: Partial<
    Pick<
      MediaItem,
      'status' | 'rating' | 'tags' | 'review' | 'category' | 'synopsis' | 'palette'
    >
  >,
  database: CineVaultDB = db
): Promise<MediaItem | undefined> {
  const existing = await database.mediaItems.get(id);
  if (!existing) return undefined;

  const updated: MediaItem = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
    syncPending: 1,
  };
  await database.mediaItems.put(updated);
  return updated;
}

export async function softDeleteMediaItem(
  id: string,
  database: CineVaultDB = db
): Promise<void> {
  const existing = await database.mediaItems.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  await database.mediaItems.put({
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncPending: 1,
  });
}

export async function getActiveMediaItems(
  database: CineVaultDB = db
): Promise<MediaItem[]> {
  const all = await database.mediaItems.toArray();
  return all
    .filter((item) => item.deletedAt === null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addCustomTag(
  rawTag: string,
  database: CineVaultDB = db
): Promise<string | null> {
  const cleaned = rawTag.trim().slice(0, 28);
  if (!cleaned) return null;
  await database.customTags.put({
    name: cleaned,
    createdAt: new Date().toISOString(),
  });
  return cleaned;
}

export async function saveRecommendationsForSource(
  sourceItemId: string,
  items: Omit<RecommendationItem, 'id' | 'sourceItemId' | 'createdAt'>[],
  database: CineVaultDB = db
): Promise<RecommendationItem[]> {
  const now = new Date().toISOString();
  const rows: RecommendationItem[] = items.map((rec) => ({
    ...rec,
    id: `${sourceItemId}:${rec.source}:${rec.externalId}`,
    sourceItemId,
    createdAt: now,
  }));

  await database.transaction('rw', database.recommendations, async () => {
    await database.recommendations.clear();
    if (rows.length > 0) {
      await database.recommendations.bulkPut(rows);
    }
  });
  return rows;
}

export async function dismissRecommendation(
  source: string,
  externalId: string,
  database: CineVaultDB = db
): Promise<void> {
  const key = `${source}:${externalId}`;
  await database.transaction(
    'rw',
    database.dismissedRecs,
    database.recommendations,
    async () => {
      await database.dismissedRecs.put({
        key,
        dismissedAt: new Date().toISOString(),
      });
      await database.recommendations
        .where('[source+externalId]')
        .equals([source, externalId])
        .delete();
    }
  );
}

export async function exportLibraryToJson(
  database: CineVaultDB = db
): Promise<CineVaultExportPayload> {
  const [items, customTags] = await Promise.all([
    database.mediaItems.toArray(),
    database.customTags.toArray(),
  ]);

  return {
    schema: 'cinevault_export_v1',
    exportedAt: new Date().toISOString(),
    items: items.filter((item) => item.deletedAt === null),
    customTags: customTags.map((t) => t.name),
  };
}

const VALID_CATEGORIES = new Set<MediaCategory>([
  'anime',
  'anime_movie',
  'movie',
  'series',
]);

export async function importLibraryFromJson(
  rawJson: string,
  database: CineVaultDB = db
): Promise<{ imported: number; updated: number; skipped: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Arquivo JSON inválido.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as CineVaultExportPayload).items)
  ) {
    throw new Error('Formato de backup CineVault não reconhecido.');
  }

  const payload = parsed as Partial<CineVaultExportPayload>;
  let imported = 0;
  let updated = 0;
  let skipped = 0;

  await database.transaction(
    'rw',
    database.mediaItems,
    database.customTags,
    async () => {
      for (const raw of payload.items ?? []) {
        if (!raw || typeof raw !== 'object' || !raw.title) {
          skipped++;
          continue;
        }
        const category: MediaCategory = VALID_CATEGORIES.has(raw.category)
          ? raw.category
          : 'movie';
        const status: WatchStatus =
          raw.status === 'watched' ? 'watched' : 'want_to_watch';
        const source = raw.source ?? 'manual';
        const externalId = String(raw.externalId ?? raw.id ?? generateId());
        const now = new Date().toISOString();

        const incoming: MediaItem = {
          id: raw.id || generateId(),
          externalId,
          source,
          category,
          title: String(raw.title),
          originalTitle: raw.originalTitle ? String(raw.originalTitle) : undefined,
          year: typeof raw.year === 'number' ? raw.year : null,
          posterUrl: raw.posterUrl ? String(raw.posterUrl) : null,
          palette:
            Array.isArray(raw.palette) && raw.palette.length === 2
              ? [String(raw.palette[0]), String(raw.palette[1])]
              : getFallbackPalette(String(raw.title)),
          synopsis: typeof raw.synopsis === 'string' ? raw.synopsis : '',
          genres: Array.isArray(raw.genres) ? raw.genres.map(String) : [],
          status,
          rating:
            typeof raw.rating === 'number' && raw.rating >= 0.5 && raw.rating <= 5
              ? Math.round(raw.rating * 2) / 2
              : null,
          tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
          review: typeof raw.review === 'string' ? raw.review : '',
          createdAt: raw.createdAt || now,
          updatedAt: raw.updatedAt || now,
          deletedAt: raw.deletedAt ?? null,
          syncPending: 1,
        };

        const existingById = await database.mediaItems.get(incoming.id);
        const existingByExt =
          existingById ??
          (await database.mediaItems
            .where('[source+externalId]')
            .equals([incoming.source, incoming.externalId])
            .first());

        if (!existingByExt) {
          await database.mediaItems.put(incoming);
          imported++;
        } else if (incoming.updatedAt > existingByExt.updatedAt) {
          await database.mediaItems.put({
            ...incoming,
            id: existingByExt.id,
            syncPending: 1,
          });
          updated++;
        } else {
          skipped++;
        }
      }

      if (Array.isArray(payload.customTags)) {
        for (const tag of payload.customTags) {
          if (typeof tag === 'string' && tag.trim()) {
            await database.customTags.put({
              name: tag.trim().slice(0, 28),
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
    }
  );

  return { imported, updated, skipped };
}

/**
 * Pure Last-Write-Wins merge helper used by Supabase sync and unit tests.
 */
export function resolveLwwConflict(
  local: MediaItem | undefined,
  remote: MediaItem
): MediaItem {
  if (!local) {
    return { ...remote, syncPending: 0 };
  }
  if (remote.updatedAt > local.updatedAt) {
    return { ...remote, syncPending: 0 };
  }
  return local;
}
