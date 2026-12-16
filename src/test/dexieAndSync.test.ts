import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addMediaFromPreview,
  CineVaultDB,
  exportLibraryToJson,
  getActiveMediaItems,
  importLibraryFromJson,
  resolveLwwConflict,
  softDeleteMediaItem,
  updateMediaDetails,
} from '../db/dexie';
import type { MediaItem } from '../types/media';

describe('Dexie Local-First DB, LWW Sync & JSON Backup', () => {
  let testDb: CineVaultDB;

  beforeEach(() => {
    testDb = new CineVaultDB(`CineVaultTest_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('adds, updates personal rating/tags/review, and soft-deletes items', async () => {
    const item = await addMediaFromPreview(
      {
        externalId: '154587',
        source: 'anilist',
        category: 'anime',
        title: 'Sousou no Frieren',
        year: 2023,
        posterUrl: 'https://example.com/frieren.jpg',
        rawSynopsis: 'Uma jornada pós-vitória sobre memória e tempo.',
        genres: ['Fantasia', 'Drama'],
      },
      'want_to_watch',
      ['120, 160, 220', '168, 85, 247'],
      testDb
    );

    expect(item.status).toBe('want_to_watch');
    expect(item.syncPending).toBe(1);

    const updated = await updateMediaDetails(
      item.id,
      {
        status: 'watched',
        rating: 4.5,
        tags: ['Obra-prima', 'Emocionante'],
        review: 'Contemplativo e marcante.',
      },
      testDb
    );

    expect(updated?.rating).toBe(4.5);
    expect(updated?.tags).toEqual(['Obra-prima', 'Emocionante']);
    expect(updated?.status).toBe('watched');

    await softDeleteMediaItem(item.id, testDb);
    const active = await getActiveMediaItems(testDb);
    expect(active).toHaveLength(0);

    const rawRow = await testDb.mediaItems.get(item.id);
    expect(rawRow?.deletedAt).not.toBeNull();
  });

  it('resolves Last-Write-Wins sync conflicts deterministically by updatedAt', () => {
    const base: MediaItem = {
      id: 'uuid-1',
      externalId: '100',
      source: 'tmdb',
      category: 'movie',
      title: 'Duna',
      year: 2021,
      posterUrl: null,
      palette: ['200, 150, 80', '120, 80, 40'],
      synopsis: 'Sinopse',
      genres: ['Ficção Científica'],
      status: 'want_to_watch',
      rating: null,
      tags: [],
      review: '',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
      deletedAt: null,
      syncPending: 1,
    };

    const newerRemote: MediaItem = {
      ...base,
      status: 'watched',
      rating: 5,
      updatedAt: '2026-01-03T12:00:00.000Z',
    };
    const olderRemote: MediaItem = {
      ...base,
      status: 'watched',
      rating: 3,
      updatedAt: '2026-01-01T12:00:00.000Z',
    };

    expect(resolveLwwConflict(base, newerRemote).rating).toBe(5);
    expect(resolveLwwConflict(base, olderRemote).status).toBe('want_to_watch');
  });

  it('exports and imports JSON without creating duplicates', async () => {
    await addMediaFromPreview(
      {
        externalId: '129',
        source: 'anilist',
        category: 'anime_movie',
        title: 'Sen to Chihiro no Kamikakushi',
        year: 2001,
        posterUrl: null,
        rawSynopsis: 'Viagem de Chihiro pelo mundo dos espíritos.',
        genres: ['Fantasia'],
      },
      'watched',
      undefined,
      testDb
    );

    const exported = await exportLibraryToJson(testDb);
    expect(exported.schema).toBe('cinevault_export_v1');
    expect(exported.items).toHaveLength(1);

    // Import into a fresh DB
    const secondDb = new CineVaultDB(
      `CineVaultImport_${Math.random().toString(36).slice(2)}`
    );
    const firstImport = await importLibraryFromJson(
      JSON.stringify(exported),
      secondDb
    );
    expect(firstImport.imported).toBe(1);

    // Re-importing same snapshot skips duplicate
    const secondImport = await importLibraryFromJson(
      JSON.stringify(exported),
      secondDb
    );
    expect(secondImport.imported).toBe(0);
    expect(secondImport.skipped).toBe(1);

    await secondDb.delete();
  });
});
