import { db, saveRecommendationsForSource } from '../db/dexie';
import type { MediaItem, RecommendationItem } from '../types/media';
import { CATEGORY_LABELS } from '../types/media';
import { aiOrchestrator } from './aiOrchestrator';
import { fetchRecommendationCandidates, truncateSynopsis } from './mediaApi';

/**
 * Generates and persists recommendations inspired by the newly added library item.
 * Combines public media APIs with Gemini (primary) / Groq (fallback) curation,
 * degrading gracefully to genre-overlap ranking when AI keys are absent.
 */
export async function refreshRecommendationsForItem(
  sourceItem: MediaItem
): Promise<RecommendationItem[]> {
  const [libraryItems, dismissed] = await Promise.all([
    db.mediaItems.toArray(),
    db.dismissedRecs.toArray(),
  ]);

  const excludeKeys = new Set<string>();
  for (const item of libraryItems) {
    if (item.deletedAt === null) {
      excludeKeys.add(`${item.source}:${item.externalId}`);
    }
  }
  for (const d of dismissed) {
    excludeKeys.add(d.key);
  }

  const candidates = await fetchRecommendationCandidates(sourceItem, excludeKeys);
  if (candidates.length === 0) {
    return [];
  }

  // Ask Gemini (with Groq real-failure fallback) to rank & justify in PT-BR
  const curated = await aiOrchestrator.curateRecommendations(
    sourceItem,
    candidates.map((c) => ({
      externalId: c.externalId,
      title: c.title,
      year: c.year,
      genres: c.genres,
      rawSynopsis: c.rawSynopsis,
    })),
    6
  );

  const byId = new Map(candidates.map((c) => [c.externalId, c]));
  const ordered: Array<{
    candidate: (typeof candidates)[number];
    reason: string;
  }> = [];

  if (curated && curated.length > 0) {
    for (const pick of curated) {
      const candidate = byId.get(pick.externalId);
      if (candidate) {
        ordered.push({ candidate, reason: pick.reason });
      }
    }
  }

  // Deterministic genre-overlap fallback if AI is unconfigured or returned fewer picks
  if (ordered.length === 0) {
    const sourceGenreSet = new Set(sourceItem.genres.map((g) => g.toLowerCase()));
    const ranked = [...candidates]
      .map((c) => {
        const shared = c.genres.filter((g) => sourceGenreSet.has(g.toLowerCase()));
        const score = shared.length * 3 + (c.score ?? 6) * 0.4;
        return { candidate: c, shared, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    for (const entry of ranked) {
      const reason =
        entry.shared.length > 0
          ? `Combina o estilo de ${entry.shared.slice(0, 2).join(' e ')} em ${CATEGORY_LABELS[sourceItem.category]}.`
          : `Sugestão alinhada ao clima de ${sourceItem.title}.`;
      ordered.push({ candidate: entry.candidate, reason });
    }
  }

  return saveRecommendationsForSource(
    sourceItem.id,
    ordered.map(({ candidate, reason }) => ({
      externalId: candidate.externalId,
      source: candidate.source,
      category: candidate.category,
      title: candidate.title,
      originalTitle: candidate.originalTitle,
      year: candidate.year,
      posterUrl: candidate.posterUrl,
      accentHex: candidate.accentHex ?? null,
      synopsis: truncateSynopsis(candidate.rawSynopsis, 260),
      genres: candidate.genres,
      reason,
    }))
  );
}
