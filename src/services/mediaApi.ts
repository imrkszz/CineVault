import type {
  MediaCategory,
  MediaItem,
  SearchCategoryMode,
  SearchPreviewItem,
} from '../types/media';
import { getEffectiveConfig } from './preferences';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_BASE = 'https://image.tmdb.org/t/p/w500';
const ANILIST_URL = 'https://graphql.anilist.co';
const JIKAN_BASE = 'https://api.jikan.moe/v4';

const TMDB_GENRES_PT: Record<number, string> = {
  28: 'Ação',
  12: 'Aventura',
  16: 'Animação',
  35: 'Comédia',
  80: 'Crime',
  99: 'Documentário',
  18: 'Drama',
  10751: 'Família',
  14: 'Fantasia',
  36: 'História',
  27: 'Terror',
  10402: 'Música',
  9648: 'Mistério',
  10749: 'Romance',
  878: 'Ficção Científica',
  53: 'Suspense',
  10752: 'Guerra',
  37: 'Faroeste',
  10759: 'Ação e Aventura',
  10765: 'Sci-Fi e Fantasia',
  10768: 'Guerra e Política',
};

const ANIME_GENRES_PT: Record<string, string> = {
  Action: 'Ação',
  Adventure: 'Aventura',
  Comedy: 'Comédia',
  Drama: 'Drama',
  Ecchi: 'Ecchi',
  Fantasy: 'Fantasia',
  Horror: 'Terror',
  'Mahou Shoujo': 'Garota Mágica',
  Mecha: 'Mecha',
  Music: 'Música',
  Mystery: 'Mistério',
  Psychological: 'Psicológico',
  Romance: 'Romance',
  'Sci-Fi': 'Ficção Científica',
  'Slice of Life': 'Slice of Life',
  Sports: 'Esportes',
  Supernatural: 'Sobrenatural',
  Thriller: 'Suspense',
};

export function stripHtml(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateSynopsis(text: string, maxLen = 250): string {
  const clean = stripHtml(text);
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function classifyAnimeFormat(
  format: string | null | undefined
): MediaCategory {
  const upper = (format ?? '').toUpperCase();
  if (upper === 'MOVIE') return 'anime_movie';
  return 'anime';
}

export function classifyTmdbMedia(params: {
  mediaType: 'movie' | 'tv';
  genreIds?: number[];
  originalLanguage?: string;
  originCountry?: string[];
}): MediaCategory {
  const genres = params.genreIds ?? [];
  const isAnimation = genres.includes(16);
  const isJapanese =
    params.originalLanguage === 'ja' ||
    (params.originCountry ?? []).includes('JP');

  if (params.mediaType === 'movie') {
    return isAnimation && isJapanese ? 'anime_movie' : 'movie';
  }
  return isAnimation && isJapanese ? 'anime' : 'series';
}

function translateAnimeGenre(genre: string): string {
  return ANIME_GENRES_PT[genre] ?? genre;
}

function buildTmdbFetch(
  path: string,
  params: Record<string, string>,
  apiKey: string
): { url: string; headers: HeadersInit } {
  const isBearerToken = apiKey.length > 50 && apiKey.includes('.');
  const search = new URLSearchParams({
    language: 'pt-BR',
    include_adult: 'false',
    ...params,
  });

  if (!isBearerToken) {
    search.set('api_key', apiKey);
  }

  return {
    url: `${TMDB_BASE}${path}?${search.toString()}`,
    headers: isBearerToken
      ? { Authorization: `Bearer ${apiKey}`, accept: 'application/json' }
      : { accept: 'application/json' },
  };
}

interface AniListNode {
  id: number;
  format?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null } | null;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  } | null;
  coverImage?: {
    large?: string | null;
    extraLarge?: string | null;
    color?: string | null;
  } | null;
  description?: string | null;
  genres?: string[] | null;
  averageScore?: number | null;
}

function mapAniListNode(node: AniListNode): SearchPreviewItem {
  const romaji = node.title?.romaji?.trim() || '';
  const english = node.title?.english?.trim() || '';
  const native = node.title?.native?.trim() || '';

  // Keep the most recognizable anime title (Romaji/English) and preserve alternate in originalTitle
  const primaryTitle = romaji || english || native || 'Sem título';
  const altTitle =
    english && english.toLowerCase() !== primaryTitle.toLowerCase()
      ? english
      : native && native !== primaryTitle
        ? native
        : undefined;

  return {
    externalId: String(node.id),
    source: 'anilist',
    category: classifyAnimeFormat(node.format),
    title: primaryTitle,
    originalTitle: altTitle,
    year: node.seasonYear ?? node.startDate?.year ?? null,
    posterUrl: node.coverImage?.extraLarge ?? node.coverImage?.large ?? null,
    accentHex: node.coverImage?.color ?? null,
    rawSynopsis: stripHtml(node.description),
    genres: (node.genres ?? []).map(translateAnimeGenre),
    score: node.averageScore ? node.averageScore / 10 : null,
  };
}

async function searchAniList(
  query: string,
  categoryFilter: 'anime' | 'anime_movie' | 'both'
): Promise<SearchPreviewItem[]> {
  const formatFilter =
    categoryFilter === 'anime_movie'
      ? ['MOVIE']
      : categoryFilter === 'anime'
        ? ['TV', 'TV_SHORT', 'OVA', 'ONA']
        : ['TV', 'TV_SHORT', 'OVA', 'ONA', 'MOVIE'];

  const gql = `
    query ($search: String, $formats: [MediaFormat]) {
      Page(page: 1, perPage: 8) {
        media(search: $search, type: ANIME, format_in: $formats, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          id
          format
          seasonYear
          startDate { year }
          title { romaji english native }
          coverImage { extraLarge large color }
          description(asHtml: false)
          genres
          averageScore
        }
      }
    }
  `;

  const res = await fetch(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: gql,
      variables: { search: query, formats: formatFilter },
    }),
  });

  if (!res.ok) {
    throw new Error(`AniList HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: { Page?: { media?: AniListNode[] } };
  };
  return (json.data?.Page?.media ?? []).map(mapAniListNode);
}

interface JikanAnime {
  mal_id: number;
  type?: string | null;
  title?: string;
  title_english?: string | null;
  title_japanese?: string | null;
  year?: number | null;
  aired?: { prop?: { from?: { year?: number | null } } };
  images?: {
    webp?: { large_image_url?: string | null; image_url?: string | null };
    jpg?: { large_image_url?: string | null; image_url?: string | null };
  };
  synopsis?: string | null;
  genres?: Array<{ name: string }>;
  score?: number | null;
}

async function searchJikan(
  query: string,
  categoryFilter: 'anime' | 'anime_movie' | 'both'
): Promise<SearchPreviewItem[]> {
  const params = new URLSearchParams({
    q: query,
    limit: '8',
    sfw: 'true',
  });
  if (categoryFilter === 'anime_movie') params.set('type', 'movie');
  if (categoryFilter === 'anime') params.set('type', 'tv');

  const res = await fetch(`${JIKAN_BASE}/anime?${params.toString()}`);
  if (!res.ok) throw new Error(`Jikan HTTP ${res.status}`);
  const json = (await res.json()) as { data?: JikanAnime[] };

  return (json.data ?? []).map((item) => {
    const primaryTitle = item.title || item.title_english || 'Sem título';
    const alt =
      item.title_english &&
      item.title_english.toLowerCase() !== primaryTitle.toLowerCase()
        ? item.title_english
        : item.title_japanese ?? undefined;

    return {
      externalId: String(item.mal_id),
      source: 'jikan',
      category: classifyAnimeFormat(item.type),
      title: primaryTitle,
      originalTitle: alt,
      year: item.year ?? item.aired?.prop?.from?.year ?? null,
      posterUrl:
        item.images?.webp?.large_image_url ??
        item.images?.jpg?.large_image_url ??
        item.images?.jpg?.image_url ??
        null,
      rawSynopsis: stripHtml(item.synopsis),
      genres: (item.genres ?? []).map((g) => translateAnimeGenre(g.name)),
      score: item.score ?? null,
    };
  });
}

async function searchAnimesWithFallback(
  query: string,
  categoryFilter: 'anime' | 'anime_movie' | 'both'
): Promise<SearchPreviewItem[]> {
  try {
    const anilist = await searchAniList(query, categoryFilter);
    if (anilist.length > 0) return anilist;
  } catch {
    // Fallback cleanly to Jikan
  }
  try {
    return await searchJikan(query, categoryFilter);
  } catch {
    return [];
  }
}

interface TmdbResult {
  id: number;
  media_type?: 'movie' | 'tv' | 'person';
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  overview?: string;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
  vote_average?: number;
}

async function searchTmdb(
  query: string,
  mode: 'movie' | 'series' | 'multi',
  apiKey: string
): Promise<SearchPreviewItem[]> {
  const endpoint =
    mode === 'movie'
      ? '/search/movie'
      : mode === 'series'
        ? '/search/tv'
        : '/search/multi';

  const { url, headers } = buildTmdbFetch(endpoint, { query }, apiKey);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`TMDB HTTP ${res.status}`);
  }

  const json = (await res.json()) as { results?: TmdbResult[] };
  const rows = (json.results ?? []).filter(
    (r) => !r.media_type || r.media_type === 'movie' || r.media_type === 'tv'
  );

  return rows.slice(0, 8).map((row) => {
    const mediaType: 'movie' | 'tv' =
      mode === 'movie'
        ? 'movie'
        : mode === 'series'
          ? 'tv'
          : row.media_type === 'tv'
            ? 'tv'
            : 'movie';

    const category =
      mode === 'movie'
        ? 'movie'
        : mode === 'series'
          ? 'series'
          : classifyTmdbMedia({
              mediaType,
              genreIds: row.genre_ids,
              originalLanguage: row.original_language,
              originCountry: row.origin_country,
            });

    const title = (row.title ?? row.name ?? 'Sem título').trim();
    const originalTitleRaw = (
      row.original_title ??
      row.original_name ??
      ''
    ).trim();
    const dateStr = row.release_date ?? row.first_air_date ?? '';
    const year = dateStr ? Number(dateStr.slice(0, 4)) || null : null;

    return {
      externalId: `${mediaType}:${row.id}`,
      source: 'tmdb',
      category,
      title,
      originalTitle:
        originalTitleRaw &&
        originalTitleRaw.toLowerCase() !== title.toLowerCase()
          ? originalTitleRaw
          : undefined,
      year,
      posterUrl: row.poster_path ? `${TMDB_IMG_BASE}${row.poster_path}` : null,
      rawSynopsis: (row.overview ?? '').trim(),
      genres: (row.genre_ids ?? [])
        .map((id) => TMDB_GENRES_PT[id])
        .filter((g): g is string => Boolean(g)),
      score: row.vote_average ?? null,
    };
  });
}

export interface MediaSearchResponse {
  results: SearchPreviewItem[];
  needsTmdbKey: boolean;
  notice?: string;
}

export async function searchMediaCatalog(
  rawQuery: string,
  mode: SearchCategoryMode
): Promise<MediaSearchResponse> {
  const query = rawQuery.trim();
  if (query.length < 2) {
    return { results: [], needsTmdbKey: false };
  }

  const { tmdbApiKey } = getEffectiveConfig();

  if (mode === 'anime') {
    const results = await searchAnimesWithFallback(query, 'anime');
    return { results, needsTmdbKey: false };
  }

  if (mode === 'anime_movie') {
    const results = await searchAnimesWithFallback(query, 'anime_movie');
    return { results, needsTmdbKey: false };
  }

  if (mode === 'movie' || mode === 'series') {
    if (!tmdbApiKey) {
      return {
        results: [],
        needsTmdbKey: true,
        notice:
          'Configure sua chave gratuita do TMDB em Configurações (ou .env) para buscar Filmes e Séries.',
      };
    }
    const results = await searchTmdb(query, mode, tmdbApiKey);
    return { results, needsTmdbKey: false };
  }

  // mode === 'auto': combine TMDB (if key present) and AniList/Jikan in parallel
  const [tmdbRes, animeRes] = await Promise.all([
    tmdbApiKey
      ? searchTmdb(query, 'multi', tmdbApiKey).catch(() => [] as SearchPreviewItem[])
      : Promise.resolve([] as SearchPreviewItem[]),
    searchAnimesWithFallback(query, 'both'),
  ]);

  // Interleave prioritizing exact/prefix matches and avoid duplicates across TMDB/AniList
  const merged: SearchPreviewItem[] = [];
  const seenNormalized = new Set<string>();
  const qLower = query.toLowerCase();

  const pool = [...tmdbRes, ...animeRes].sort((a, b) => {
    const aExact = a.title.toLowerCase() === qLower ? 2 : a.title.toLowerCase().startsWith(qLower) ? 1 : 0;
    const bExact = b.title.toLowerCase() === qLower ? 2 : b.title.toLowerCase().startsWith(qLower) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    // Prefer AniList for anime categories over TMDB duplicates
    const aPrefer = (a.category === 'anime' || a.category === 'anime_movie') && a.source === 'anilist' ? 1 : 0;
    const bPrefer = (b.category === 'anime' || b.category === 'anime_movie') && b.source === 'anilist' ? 1 : 0;
    if (aPrefer !== bPrefer) return bPrefer - aPrefer;
    return (b.score ?? 0) - (a.score ?? 0);
  });

  for (const item of pool) {
    const normKey = `${item.category}:${item.title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (seenNormalized.has(normKey)) continue;
    seenNormalized.add(normKey);
    merged.push(item);
    if (merged.length >= 8) break;
  }

  return {
    results: merged,
    needsTmdbKey: !tmdbApiKey && merged.length === 0,
    notice: !tmdbApiKey
      ? 'Animes e Filmes de Anime ativos via AniList. Adicione a chave TMDB nas Configurações para incluir Filmes e Séries.'
      : undefined,
  };
}

/**
 * Fetches candidate recommendations aligned with the recently added item's category and style.
 */
export async function fetchRecommendationCandidates(
  sourceItem: MediaItem,
  excludeKeys: Set<string>
): Promise<SearchPreviewItem[]> {
  const { tmdbApiKey } = getEffectiveConfig();
  const candidates: SearchPreviewItem[] = [];
  const seen = new Set<string>(excludeKeys);
  seen.add(`${sourceItem.source}:${sourceItem.externalId}`);

  const pushUnique = (item: SearchPreviewItem) => {
    const key = `${item.source}:${item.externalId}`;
    if (seen.has(key)) return;
    if (item.category !== sourceItem.category) return;
    seen.add(key);
    candidates.push(item);
  };

  if (sourceItem.category === 'anime' || sourceItem.category === 'anime_movie') {
    const formats =
      sourceItem.category === 'anime_movie'
        ? ['MOVIE']
        : ['TV', 'TV_SHORT', 'OVA', 'ONA'];

    // 1. Try AniList direct recommendations when externalId is numeric AniList ID
    if (sourceItem.source === 'anilist' && /^\d+$/.test(sourceItem.externalId)) {
      try {
        const gql = `
          query ($id: Int) {
            Media(id: $id, type: ANIME) {
              recommendations(perPage: 12, sort: RATING_DESC) {
                nodes {
                  mediaRecommendation {
                    id
                    format
                    seasonYear
                    startDate { year }
                    title { romaji english native }
                    coverImage { extraLarge large color }
                    description(asHtml: false)
                    genres
                    averageScore
                  }
                }
              }
            }
          }
        `;
        const res = await fetch(ANILIST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: gql,
            variables: { id: Number(sourceItem.externalId) },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            data?: {
              Media?: {
                recommendations?: {
                  nodes?: Array<{ mediaRecommendation?: AniListNode | null }>;
                };
              };
            };
          };
          for (const node of json.data?.Media?.recommendations?.nodes ?? []) {
            if (node.mediaRecommendation) {
              pushUnique(mapAniListNode(node.mediaRecommendation));
            }
          }
        }
      } catch {
        // Ignore and proceed to genre-based query
      }
    }

    // 2. Supplement with AniList genre-matched titles in the same format
    if (candidates.length < 8) {
      try {
        const reverseGenreMap = Object.entries(ANIME_GENRES_PT).reduce<
          Record<string, string>
        >((acc, [en, pt]) => {
          acc[pt.toLowerCase()] = en;
          return acc;
        }, {});
        const englishGenres = sourceItem.genres
          .map((g) => reverseGenreMap[g.toLowerCase()] ?? g)
          .slice(0, 2);

        const gql = `
          query ($genres: [String], $formats: [MediaFormat]) {
            Page(page: 1, perPage: 14) {
              media(type: ANIME, format_in: $formats, genre_in: $genres, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) {
                id
                format
                seasonYear
                startDate { year }
                title { romaji english native }
                coverImage { extraLarge large color }
                description(asHtml: false)
                genres
                averageScore
              }
            }
          }
        `;
        const res = await fetch(ANILIST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: gql,
            variables: {
              genres: englishGenres.length > 0 ? englishGenres : undefined,
              formats,
            },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            data?: { Page?: { media?: AniListNode[] } };
          };
          for (const node of json.data?.Page?.media ?? []) {
            pushUnique(mapAniListNode(node));
          }
        }
      } catch {
        // Ignore network error
      }
    }

    return candidates.slice(0, 14);
  }

  // Movies & Series via TMDB
  if (tmdbApiKey && sourceItem.source === 'tmdb') {
    const [mediaTypeRaw, numericId] = sourceItem.externalId.split(':');
    const mediaType: 'movie' | 'tv' =
      mediaTypeRaw === 'tv' || sourceItem.category === 'series' ? 'tv' : 'movie';

    if (numericId) {
      for (const suffix of ['recommendations', 'similar']) {
        if (candidates.length >= 12) break;
        try {
          const { url, headers } = buildTmdbFetch(
            `/${mediaType}/${numericId}/${suffix}`,
            { page: '1' },
            tmdbApiKey
          );
          const res = await fetch(url, { headers });
          if (!res.ok) continue;
          const json = (await res.json()) as { results?: TmdbResult[] };
          for (const row of json.results ?? []) {
            const title = (row.title ?? row.name ?? '').trim();
            if (!title) continue;
            const dateStr = row.release_date ?? row.first_air_date ?? '';
            const year = dateStr ? Number(dateStr.slice(0, 4)) || null : null;
            pushUnique({
              externalId: `${mediaType}:${row.id}`,
              source: 'tmdb',
              category: sourceItem.category,
              title,
              originalTitle:
                (row.original_title ?? row.original_name) !== title
                  ? (row.original_title ?? row.original_name)
                  : undefined,
              year,
              posterUrl: row.poster_path
                ? `${TMDB_IMG_BASE}${row.poster_path}`
                : null,
              rawSynopsis: (row.overview ?? '').trim(),
              genres: (row.genre_ids ?? [])
                .map((id) => TMDB_GENRES_PT[id])
                .filter((g): g is string => Boolean(g)),
              score: row.vote_average ?? null,
            });
          }
        } catch {
          // Ignore and try next suffix
        }
      }
    }
  }

  return candidates.slice(0, 14);
}
