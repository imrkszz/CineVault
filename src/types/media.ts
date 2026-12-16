export type MediaCategory = 'anime' | 'anime_movie' | 'movie' | 'series';

export type CategoryFilter = 'all' | MediaCategory;

export type SearchCategoryMode = 'auto' | MediaCategory;

export type WatchStatus = 'want_to_watch' | 'watched';

export type StatusFilter = 'all' | WatchStatus;

export type SortOption = 'recent' | 'rating' | 'alpha';

export type MediaSource = 'tmdb' | 'anilist' | 'jikan' | 'manual';

export type ScrollMode = 'manual' | 'clean';

export interface MediaItem {
  id: string;
  externalId: string;
  source: MediaSource;
  category: MediaCategory;
  title: string;
  originalTitle?: string;
  year: number | null;
  posterUrl: string | null;
  /** Two RGB triplets like ["99, 102, 241", "236, 72, 153"] for subtle ambient glow */
  palette: [string, string];
  synopsis: string;
  genres: string[];
  status: WatchStatus;
  /** 0.5 to 5.0 in 0.5 increments, or null */
  rating: number | null;
  tags: string[];
  review: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** 1 when local changes have not yet been pushed to Supabase */
  syncPending: 0 | 1;
}

export interface SearchPreviewItem {
  externalId: string;
  source: MediaSource;
  category: MediaCategory;
  title: string;
  originalTitle?: string;
  year: number | null;
  posterUrl: string | null;
  /** Optional server-provided dominant hex color (e.g. AniList coverImage.color) */
  accentHex?: string | null;
  rawSynopsis: string;
  shortSynopsis?: string;
  genres: string[];
  score?: number | null;
}

export interface RecommendationItem {
  id: string;
  sourceItemId: string;
  externalId: string;
  source: MediaSource;
  category: MediaCategory;
  title: string;
  originalTitle?: string;
  year: number | null;
  posterUrl: string | null;
  accentHex?: string | null;
  synopsis: string;
  genres: string[];
  reason: string;
  createdAt: string;
}

export interface DismissedRecommendation {
  key: string; // `${source}:${externalId}`
  dismissedAt: string;
}

export interface CustomTag {
  name: string;
  createdAt: string;
}

export interface AppMetaEntry {
  key: string;
  value: string;
}

export interface DevicePreferences {
  scrollMode: ScrollMode;
  tmdbApiKey: string;
  geminiApiKey: string;
  geminiModel: string;
  groqApiKey: string;
  groqModel: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface AiProviderState {
  activeProvider: 'gemini' | 'groq' | 'none';
  fallbackActive: boolean;
  cooldownUntil: number | null;
  lastErrorReason: string | null;
  consecutiveFailures: number;
}

export interface SyncState {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  lastSyncedAt: string | null;
  userEmail: string | null;
  errorMessage: string | null;
}

export interface CineVaultExportPayload {
  schema: 'cinevault_export_v1';
  exportedAt: string;
  items: MediaItem[];
  customTags: string[];
}

export const CATEGORY_ORDER: MediaCategory[] = [
  'anime',
  'anime_movie',
  'movie',
  'series',
];

export const CATEGORY_LABELS: Record<MediaCategory, string> = {
  anime: 'Animes',
  anime_movie: 'Filmes de Anime',
  movie: 'Filmes',
  series: 'Séries',
};

export const CATEGORY_FILTER_LABELS: Record<CategoryFilter, string> = {
  all: 'Todas categorias',
  anime: 'Animes',
  anime_movie: 'Filmes de Anime',
  movie: 'Filmes',
  series: 'Séries',
};

export const STATUS_LABELS: Record<WatchStatus, string> = {
  want_to_watch: 'Quero assistir',
  watched: 'Assistido',
};

export const PRESET_QUICK_TAGS: string[] = [
  'Obra-prima',
  'Emocionante',
  'Plot Twist',
  'Visual Incrível',
  'Conforto',
  'Maratona',
  'Reassistir',
  'Sombrio',
  'Divertido',
];
