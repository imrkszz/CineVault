import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Film,
  RefreshCw,
  Settings,
  Sparkles,
} from 'lucide-react';
import { AmbientGlowOverlay } from './components/AmbientGlowOverlay';
import { CategoryShelf } from './components/CategoryShelf';
import { DetailsSheet } from './components/DetailsSheet';
import { MediaCard } from './components/MediaCard';
import { RecommendationStrip } from './components/RecommendationStrip';
import { SettingsModal } from './components/SettingsModal';
import { TopSearchBar } from './components/TopSearchBar';
import {
  addCustomTag,
  addMediaFromPreview,
  db,
  dismissRecommendation,
  softDeleteMediaItem,
  updateMediaDetails,
} from './db/dexie';
import {
  AmbientGlowContext,
  useAmbientGlowController,
} from './hooks/useAmbientGlow';
import { usePointerCapabilities } from './hooks/usePointerCapabilities';
import { aiOrchestrator } from './services/aiOrchestrator';
import {
  loadDevicePreferences,
  subscribePreferences,
} from './services/preferences';
import { refreshRecommendationsForItem } from './services/recommendations';
import {
  getSyncState,
  refreshAuthUser,
  scheduleBackgroundSync,
  subscribeSyncState,
  syncNow,
} from './services/sync';
import type {
  AiProviderState,
  CategoryFilter,
  DevicePreferences,
  MediaCategory,
  MediaItem,
  RecommendationItem,
  SearchPreviewItem,
  SortOption,
  StatusFilter,
  SyncState,
  WatchStatus,
} from './types/media';
import {
  CATEGORY_FILTER_LABELS,
  CATEGORY_ORDER,
} from './types/media';
import { extractPosterPalette } from './utils/colorPalette';

function sortMediaItems(items: MediaItem[], sort: SortOption): MediaItem[] {
  const copy = [...items];
  if (sort === 'rating') {
    return copy.sort((a, b) => {
      const ra = a.rating ?? -1;
      const rb = b.rating ?? -1;
      if (ra !== rb) return rb - ra;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }
  if (sort === 'alpha') {
    return copy.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }
  return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function App() {
  const glowController = useAmbientGlowController();
  const { canHoverFine } = usePointerCapabilities();

  const [preferences, setPreferences] = useState<DevicePreferences>(
    loadDevicePreferences
  );
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gridInflatedIndex, setGridInflatedIndex] = useState<number | null>(
    null
  );
  const [recsLoading, setRecsLoading] = useState(false);
  const [aiState, setAiState] = useState<AiProviderState>(() =>
    aiOrchestrator.getState()
  );
  const [syncState, setSyncState] = useState<SyncState>(getSyncState);

  // Live IndexedDB queries (instant local-first updates)
  const rawLibrary = useLiveQuery(() => db.mediaItems.toArray(), [], []);
  const recommendations = useLiveQuery(
    () => db.recommendations.toArray(),
    [],
    []
  );
  const customTagRows = useLiveQuery(() => db.customTags.toArray(), [], []);

  const activeLibrary = useMemo(
    () =>
      (rawLibrary ?? [])
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [rawLibrary]
  );

  const customTags = useMemo(
    () => (customTagRows ?? []).map((t) => t.name),
    [customTagRows]
  );

  const selectedItem = useMemo(
    () => activeLibrary.find((m) => m.id === selectedItemId) ?? null,
    [activeLibrary, selectedItemId]
  );

  const latestRecSourceTitle = useMemo(() => {
    if (recommendations.length > 0) {
      const source = activeLibrary.find(
        (m) => m.id === recommendations[0].sourceItemId
      );
      if (source) return source.title;
    }
    return activeLibrary[0]?.title ?? null;
  }, [recommendations, activeLibrary]);

  // Subscribe to AI provider fallback state, device prefs, and Supabase sync
  useEffect(() => {
    const unsubAi = aiOrchestrator.subscribe(setAiState);
    const unsubPrefs = subscribePreferences(setPreferences);
    const unsubSync = subscribeSyncState(setSyncState);

    void refreshAuthUser().then((email) => {
      if (email) void syncNow();
    });

    const onOnline = () => void syncNow();
    const onFocus = () => void syncNow();
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);

    // Refresh AI fallback badge countdown while cooldown is active
    const tick = window.setInterval(() => {
      setAiState(aiOrchestrator.getState());
    }, 5000);

    return () => {
      unsubAi();
      unsubPrefs();
      unsubSync();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(tick);
    };
  }, []);

  // Configure Android status bar cleanly when running via Capacitor
  useEffect(() => {
    void (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (Capacitor.isNativePlatform()) {
          const { StatusBar, Style } = await import('@capacitor/status-bar');
          await StatusBar.setStyle({ style: Style.Dark });
          await StatusBar.setBackgroundColor({ color: '#09090B' });
        }
      } catch {
        // Ignore on desktop/web
      }
    })();
  }, []);

  const handleAddMedia = useCallback(
    async (preview: SearchPreviewItem, status: WatchStatus) => {
      const palette = await extractPosterPalette(
        preview.posterUrl,
        preview.title,
        preview.accentHex
      );
      const saved = await addMediaFromPreview(preview, status, palette);
      scheduleBackgroundSync();

      // Trigger intelligent recommendations based on newly added item
      setRecsLoading(true);
      try {
        await refreshRecommendationsForItem(saved);
      } finally {
        setRecsLoading(false);
      }
    },
    []
  );

  const handleAddFromRecommendation = useCallback(
    async (rec: RecommendationItem) => {
      await handleAddMedia(
        {
          externalId: rec.externalId,
          source: rec.source,
          category: rec.category,
          title: rec.title,
          originalTitle: rec.originalTitle,
          year: rec.year,
          posterUrl: rec.posterUrl,
          accentHex: rec.accentHex ?? null,
          rawSynopsis: rec.synopsis,
          shortSynopsis: rec.synopsis,
          genres: rec.genres,
        },
        'want_to_watch'
      );
    },
    [handleAddMedia]
  );

  const handleDismissRecommendation = useCallback(
    async (rec: RecommendationItem) => {
      await dismissRecommendation(rec.source, rec.externalId);
    },
    []
  );

  const handleUpdateDetails = useCallback(
    async (
      id: string,
      patch: Partial<Pick<MediaItem, 'status' | 'rating' | 'tags' | 'review'>>
    ) => {
      await updateMediaDetails(id, patch);
      scheduleBackgroundSync();
    },
    []
  );

  const handleRemoveItem = useCallback(async (id: string) => {
    await softDeleteMediaItem(id);
    scheduleBackgroundSync();
  }, []);

  const handleGridInflateChange = useCallback(
    (idx: number, inflated: boolean) => {
      setGridInflatedIndex((prev) => {
        if (inflated) return idx;
        return prev === idx ? null : prev;
      });
    },
    []
  );

  // Apply status filter + sort
  const filteredByStatus = useMemo(() => {
    const base =
      statusFilter === 'all'
        ? activeLibrary
        : activeLibrary.filter((m) => m.status === statusFilter);
    return sortMediaItems(base, sortBy);
  }, [activeLibrary, statusFilter, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: filteredByStatus.length,
      anime: 0,
      anime_movie: 0,
      movie: 0,
      series: 0,
    };
    for (const item of filteredByStatus) {
      counts[item.category] += 1;
    }
    return counts;
  }, [filteredByStatus]);

  const itemsByCategory = useMemo(() => {
    const map: Record<MediaCategory, MediaItem[]> = {
      anime: [],
      anime_movie: [],
      movie: [],
      series: [],
    };
    for (const item of filteredByStatus) {
      map[item.category].push(item);
    }
    return map;
  }, [filteredByStatus]);

  const singleCategoryItems =
    categoryFilter === 'all' ? [] : itemsByCategory[categoryFilter];

  const remainingCooldownSec =
    aiState.fallbackActive && aiState.cooldownUntil
      ? Math.max(0, Math.ceil((aiState.cooldownUntil - Date.now()) / 1000))
      : 0;

  return (
    <AmbientGlowContext.Provider value={glowController}>
      <div className="relative min-h-screen bg-[#09090B] text-zinc-100">
        <AmbientGlowOverlay />

        {/* Sticky Top Header & Search */}
        <header className="sticky top-0 z-30 border-b border-zinc-900/90 bg-[#09090B]/82 backdrop-blur-xl">
          <div className="mx-auto max-w-7xl px-4 py-3.5 sm:px-6">
            <div className="flex items-center justify-between gap-3">
              {/* Brand */}
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-obsidian-850 shadow-inner">
                  <Film className="h-4 w-4 text-vault-gold" />
                </div>
                <div>
                  <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                    CineVault
                  </h1>
                  <p className="hidden text-[11px] text-zinc-500 sm:block">
                    Biblioteca pessoal local-first
                  </p>
                </div>
              </div>

              {/* Right status pills + Settings */}
              <div className="flex items-center gap-2">
                {/* Discreet AI Fallback indicator (shown ONLY when Groq fallback is active) */}
                {aiState.fallbackActive && (
                  <div
                    data-testid="ai-fallback-indicator"
                    title={
                      aiState.lastErrorReason
                        ? `Groq ativo em fallback (${remainingCooldownSec}s): ${aiState.lastErrorReason}`
                        : `Groq ativo em fallback (${remainingCooldownSec}s)`
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    <span className="hidden sm:inline">IA em fallback (Groq)</span>
                    <span className="sm:hidden">Groq</span>
                  </div>
                )}

                {/* Subtle Sync Indicator when logged in */}
                {syncState.userEmail && (
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    title={`Sync Supabase: ${syncState.status}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-obsidian-850 px-2.5 py-1 text-[11px] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
                  >
                    {syncState.status === 'syncing' ? (
                      <RefreshCw className="h-3 w-3 animate-spin text-zinc-300" />
                    ) : syncState.status === 'offline' ? (
                      <CloudOff className="h-3 w-3 text-zinc-500" />
                    ) : (
                      <Cloud className="h-3 w-3 text-emerald-400" />
                    )}
                    <span className="hidden sm:inline">
                      {syncState.status === 'syncing'
                        ? 'Sincronizando'
                        : syncState.status === 'offline'
                          ? 'Offline'
                          : 'Nuvem'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Abrir configurações"
                  data-testid="open-settings-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-obsidian-850 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-obsidian-800 hover:text-white"
                >
                  <Settings className="h-4 w-4" />
                  <span className="hidden sm:inline">Configurações</span>
                </button>
              </div>
            </div>

            {/* Top Search Bar with Instant Preview */}
            <div className="mt-3">
              <TopSearchBar
                libraryItems={activeLibrary}
                onAddItem={handleAddMedia}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="relative z-10 mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6">
          {/* Horizontally Scrollable Category Tabs + Status Filter + Sort */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <nav
              aria-label="Filtrar por categoria"
              className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1"
            >
              {(
                ['all', ...CATEGORY_ORDER] as CategoryFilter[]
              ).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(cat);
                      setGridInflatedIndex(null);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-[13px] ${
                      active
                        ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                        : 'border border-zinc-800/90 bg-obsidian-850/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <span>{CATEGORY_FILTER_LABELS[cat]}</span>
                    <span
                      className={`text-[11px] ${
                        active ? 'text-zinc-600' : 'text-zinc-500'
                      }`}
                    >
                      {categoryCounts[cat]}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Lean Status Filter & Sort */}
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              <div className="inline-flex shrink-0 rounded-full border border-zinc-800/90 bg-obsidian-850/80 p-0.5">
                {(
                  [
                    { value: 'all', label: 'Todos' },
                    { value: 'want_to_watch', label: 'Quero assistir' },
                    { value: 'watched', label: 'Assistido' },
                  ] as Array<{ value: StatusFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      statusFilter === opt.value
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Ordenar biblioteca"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="shrink-0 cursor-pointer rounded-full border border-zinc-800/90 bg-obsidian-850/90 px-3 py-1.5 text-xs font-medium text-zinc-300 focus:border-zinc-600 focus:outline-none"
              >
                <option value="recent" className="bg-obsidian-900">
                  Recentes
                </option>
                <option value="rating" className="bg-obsidian-900">
                  Melhor nota
                </option>
                <option value="alpha" className="bg-obsidian-900">
                  A–Z
                </option>
              </select>
            </div>
          </div>

          {/* Discreet Recommendations Strip based on Recently Added Item */}
          <div className="mt-4">
            <RecommendationStrip
              sourceTitle={latestRecSourceTitle}
              recommendations={recommendations}
              isLoading={recsLoading}
              onAddToWatchlist={handleAddFromRecommendation}
              onDismiss={handleDismissRecommendation}
            />
          </div>

          {/* Library Sections */}
          <div className="mt-6">
            {activeLibrary.length === 0 ? (
              <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-zinc-800/80 bg-obsidian-900/75 p-8 text-center backdrop-blur-md">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-obsidian-850 text-vault-gold">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-white">
                  Sua biblioteca está pronta
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  Use a barra de pesquisa acima para adicionar{' '}
                  <strong className="text-zinc-200">Animes</strong>,{' '}
                  <strong className="text-zinc-200">Filmes de Anime</strong>,{' '}
                  <strong className="text-zinc-200">Filmes</strong> ou{' '}
                  <strong className="text-zinc-200">Séries</strong>. Tudo fica
                  salvo instantaneamente no seu dispositivo.
                </p>
                <p className="mt-3 text-xs text-zinc-500">
                  Dica: Animes e Filmes de Anime já funcionam agora sem nenhuma
                  chave (ex.: busque por <em>Frieren</em> ou{' '}
                  <em>Spirited Away</em>).
                </p>
              </div>
            ) : filteredByStatus.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/70 bg-obsidian-900/60 p-10 text-center text-sm text-zinc-400">
                Nenhum título encontrado com o filtro selecionado.
              </div>
            ) : categoryFilter === 'all' ? (
              <div className="space-y-4">
                {CATEGORY_ORDER.map((cat) => (
                  <CategoryShelf
                    key={cat}
                    category={cat}
                    items={itemsByCategory[cat]}
                    scrollMode={preferences.scrollMode}
                    canHoverFine={canHoverFine}
                    onSelectItem={(item) => setSelectedItemId(item.id)}
                    onFocusCategory={(c) => setCategoryFilter(c)}
                  />
                ))}
              </div>
            ) : singleCategoryItems.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/70 bg-obsidian-900/60 p-10 text-center text-sm text-zinc-400">
                Você ainda não adicionou nenhum título em{' '}
                <strong className="text-zinc-200">
                  {CATEGORY_FILTER_LABELS[categoryFilter]}
                </strong>
                .
              </div>
            ) : (
              <section
                aria-label={CATEGORY_FILTER_LABELS[categoryFilter]}
                onPointerLeave={() => setGridInflatedIndex(null)}
              >
                <div className="mb-3 flex items-center gap-2.5">
                  <h2 className="text-lg font-bold text-white">
                    {CATEGORY_FILTER_LABELS[categoryFilter]}
                  </h2>
                  <span className="rounded-full bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                    {singleCategoryItems.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4 py-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {singleCategoryItems.map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      inflatedIndex={gridInflatedIndex}
                      canHoverFine={canHoverFine}
                      pushDistancePx={16}
                      layout="grid"
                      onInflateChange={handleGridInflateChange}
                      onSelect={(it) => setSelectedItemId(it.id)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>

        {/* Details Modal (Desktop) / Bottom Sheet (Mobile) — Synopsis only revealed here */}
        <DetailsSheet
          item={selectedItem}
          customTags={customTags}
          onClose={() => setSelectedItemId(null)}
          onUpdate={handleUpdateDetails}
          onAddCustomTag={addCustomTag}
          onRemove={handleRemoveItem}
        />

        {/* Settings Drawer/Modal */}
        <SettingsModal
          open={settingsOpen}
          preferences={preferences}
          syncState={syncState}
          aiState={aiState}
          onClose={() => setSettingsOpen(false)}
          onPreferencesChange={(next) => {
            setPreferences(next);
            void refreshAuthUser();
          }}
        />
      </div>
    </AmbientGlowContext.Provider>
  );
}

export default App;
