import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Film,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { aiOrchestrator } from '../services/aiOrchestrator';
import { searchMediaCatalog, truncateSynopsis } from '../services/mediaApi';
import type {
  MediaCategory,
  MediaItem,
  SearchCategoryMode,
  SearchPreviewItem,
  WatchStatus,
} from '../types/media';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../types/media';

interface TopSearchBarProps {
  libraryItems: MediaItem[];
  onAddItem: (item: SearchPreviewItem, status: WatchStatus) => Promise<void>;
  onOpenSettings: () => void;
}

const SEARCH_MODES: Array<{ value: SearchCategoryMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'anime', label: 'Animes' },
  { value: 'anime_movie', label: 'Filmes de Anime' },
  { value: 'movie', label: 'Filmes' },
  { value: 'series', label: 'Séries' },
];

export function TopSearchBar({
  libraryItems,
  onAddItem,
  onOpenSettings,
}: TopSearchBarProps) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchCategoryMode>('auto');
  const [results, setResults] = useState<SearchPreviewItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [overrideCategory, setOverrideCategory] = useState<MediaCategory | null>(
    null
  );
  const [isSearching, setIsSearching] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isSaving, setIsSaving] = useState<WatchStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsTmdbKey, setNeedsTmdbKey] = useState(false);
  const [aiSynopses, setAiSynopses] = useState<Record<string, string>>({});
  const [hasSearched, setHasSearched] = useState(false);

  const searchTokenRef = useRef(0);
  const summaryTokenRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeItem = results[selectedIndex] ?? null;
  const activeKey = activeItem
    ? `${activeItem.source}:${activeItem.externalId}`
    : '';
  const activeCategory: MediaCategory =
    overrideCategory ?? activeItem?.category ?? 'anime';

  const existingInLibrary = activeItem
    ? libraryItems.find(
        (m) =>
          m.source === activeItem.source &&
          m.externalId === activeItem.externalId
      )
    : undefined;

  const handleDiscard = () => {
    searchTokenRef.current += 1;
    summaryTokenRef.current += 1;
    setQuery('');
    setResults([]);
    setSelectedIndex(0);
    setOverrideCategory(null);
    setNotice(null);
    setNeedsTmdbKey(false);
    setHasSearched(false);
    setIsSearching(false);
    setIsSummarizing(false);
  };

  // Debounced media catalog search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSelectedIndex(0);
      setOverrideCategory(null);
      setNotice(null);
      setNeedsTmdbKey(false);
      setHasSearched(false);
      setIsSearching(false);
      return;
    }

    const token = ++searchTokenRef.current;
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchMediaCatalog(trimmed, mode);
        if (searchTokenRef.current !== token) return;
        setResults(res.results);
        setSelectedIndex(0);
        setOverrideCategory(null);
        setNotice(res.notice ?? null);
        setNeedsTmdbKey(res.needsTmdbKey);
        setHasSearched(true);
      } catch {
        if (searchTokenRef.current !== token) return;
        setResults([]);
        setNotice('Não foi possível consultar a API agora. Tente novamente.');
        setHasSearched(true);
      } finally {
        if (searchTokenRef.current === token) {
          setIsSearching(false);
        }
      }
    }, 360);

    return () => window.clearTimeout(timer);
  }, [query, mode]);

  // Summarize/translate active preview synopsis in PT-BR via Gemini/Groq when configured
  useEffect(() => {
    if (!activeItem || !activeItem.rawSynopsis) {
      setIsSummarizing(false);
      return;
    }
    const key = `${activeItem.source}:${activeItem.externalId}`;
    if (aiSynopses[key]) {
      setIsSummarizing(false);
      return;
    }

    const token = ++summaryTokenRef.current;
    setIsSummarizing(true);
    void (async () => {
      const summary = await aiOrchestrator.summarizeShortSynopsis(activeItem);
      if (summaryTokenRef.current !== token) return;
      if (summary) {
        setAiSynopses((prev) => ({ ...prev, [key]: summary }));
      }
      setIsSummarizing(false);
    })();
  }, [activeItem, aiSynopses]);

  const handleConfirmAdd = async (status: WatchStatus) => {
    if (!activeItem || isSaving) return;
    setIsSaving(status);
    try {
      const shortSynopsis =
        aiSynopses[activeKey] || truncateSynopsis(activeItem.rawSynopsis, 260);
      await onAddItem(
        {
          ...activeItem,
          category: activeCategory,
          shortSynopsis,
        },
        status
      );
      handleDiscard();
    } finally {
      setIsSaving(null);
    }
  };

  const displayedSynopsis = activeItem
    ? aiSynopses[activeKey] ||
      truncateSynopsis(activeItem.rawSynopsis, 240) ||
      'Sinopse ainda indisponível para este título.'
    : '';

  const showPreviewPanel =
    activeItem !== null ||
    (hasSearched && !isSearching && query.trim().length >= 2);

  return (
    <div className="relative z-30 w-full">
      {/* Main Search Input Row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex flex-1 items-center rounded-2xl border border-zinc-800/90 bg-obsidian-850/90 shadow-lg backdrop-blur-md transition-colors focus-within:border-zinc-600/80">
          <div className="flex items-center pl-3.5 text-zinc-400">
            {isSearching ? (
              <Loader2 className="h-4 w-4 animate-spin text-zinc-300" />
            ) : (
              <Search className="h-4 w-4" />
            )}
          </div>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') handleDiscard();
            }}
            placeholder="Buscar anime, filme de anime, filme ou série para adicionar..."
            aria-label="Pesquisar título para adicionar"
            className="w-full bg-transparent px-3 py-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none sm:text-[15px]"
          />

          {query && (
            <button
              type="button"
              onClick={handleDiscard}
              aria-label="Limpar pesquisa"
              className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Category Detection / Selection Dropdown inside bar on sm+ */}
          <div className="hidden border-l border-zinc-800 pl-2 pr-2 sm:flex">
            <select
              aria-label="Categoria da busca"
              value={mode}
              onChange={(e) => setMode(e.target.value as SearchCategoryMode)}
              className="cursor-pointer rounded-xl bg-transparent px-2 py-1.5 text-xs font-medium text-zinc-300 focus:outline-none"
            >
              {SEARCH_MODES.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-obsidian-900 text-zinc-100"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mobile category selector pills for search */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:hidden">
          {SEARCH_MODES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setMode(opt.value)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                mode === opt.value
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'border border-zinc-800 bg-obsidian-850 text-zinc-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Instant Preview Panel with Quick Discard & Alternatives */}
      {showPreviewPanel && (
        <div
          data-testid="search-preview-panel"
          className="mt-2.5 animate-fade-in-up overflow-hidden rounded-2xl border border-zinc-800/90 bg-obsidian-900/95 shadow-2xl backdrop-blur-xl"
        >
          {activeItem ? (
            <div className="p-4 sm:p-5">
              {/* Top header with prominent X / Cancelar */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800/90 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                    Prévia rápida
                  </span>
                  <select
                    aria-label="Ajustar categoria antes de salvar"
                    value={activeCategory}
                    onChange={(e) =>
                      setOverrideCategory(e.target.value as MediaCategory)
                    }
                    className="cursor-pointer rounded-full border border-zinc-700/80 bg-obsidian-800 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 focus:outline-none"
                  >
                    {CATEGORY_ORDER.map((cat) => (
                      <option
                        key={cat}
                        value={cat}
                        className="bg-obsidian-900 text-zinc-100"
                      >
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  {activeItem.year && (
                    <span className="text-xs text-zinc-400">
                      {activeItem.year}
                    </span>
                  )}
                  {isSummarizing && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <Sparkles className="h-3 w-3 animate-pulse text-vault-gold" />
                      Refinando sinopse…
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleDiscard}
                  data-testid="preview-discard-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-500 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </button>
              </div>

              {/* Preview Body: Poster + Info + Actions */}
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="relative h-44 w-28 shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-obsidian-800 sm:h-48 sm:w-32">
                  {activeItem.posterUrl ? (
                    <img
                      src={activeItem.posterUrl}
                      alt={activeItem.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-zinc-600">
                      <Film className="h-8 w-8" />
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="text-lg font-semibold leading-snug text-white">
                        {activeItem.title}
                      </h3>
                      {activeItem.originalTitle && (
                        <span className="text-xs text-zinc-400">
                          ({activeItem.originalTitle})
                        </span>
                      )}
                    </div>

                    {activeItem.genres.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {activeItem.genres.slice(0, 4).map((genre) => (
                          <span
                            key={genre}
                            className="rounded-md bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-300"
                          >
                            {genre}
                          </span>
                        ))}
                      </div>
                    )}

                    <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-zinc-300">
                      {displayedSynopsis}
                    </p>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isSaving !== null}
                      onClick={() => void handleConfirmAdd('want_to_watch')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-all hover:bg-white disabled:opacity-60 sm:text-sm"
                    >
                      {isSaving === 'want_to_watch' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : existingInLibrary?.status === 'want_to_watch' ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <BookmarkPlus className="h-4 w-4" />
                      )}
                      <span>Quero assistir</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSaving !== null}
                      onClick={() => void handleConfirmAdd('watched')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-500/25 disabled:opacity-60 sm:text-sm"
                    >
                      {isSaving === 'watched' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>Assistido</span>
                    </button>

                    {existingInLibrary && (
                      <span className="text-xs text-zinc-400">
                        Já salvo na biblioteca (atualizar status)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Alternative Results Selector */}
              {results.length > 1 && (
                <div className="mt-4 border-t border-zinc-800/80 pt-3">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Não é esse? Outros resultados ({results.length - 1})
                  </p>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {results.map((item, idx) => {
                      const isCurrent = idx === selectedIndex;
                      return (
                        <button
                          key={`${item.source}:${item.externalId}`}
                          type="button"
                          onClick={() => {
                            setSelectedIndex(idx);
                            setOverrideCategory(null);
                          }}
                          className={`flex w-44 shrink-0 items-center gap-2 rounded-xl border p-1.5 text-left transition-all ${
                            isCurrent
                              ? 'border-zinc-400/70 bg-zinc-800/80'
                              : 'border-zinc-800/80 bg-obsidian-850/70 hover:border-zinc-700 hover:bg-obsidian-800'
                          }`}
                        >
                          <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md bg-zinc-900">
                            {item.posterUrl ? (
                              <img
                                src={item.posterUrl}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                <Film className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-zinc-100">
                              {item.title}
                            </p>
                            <p className="truncate text-[10px] text-zinc-400">
                              {CATEGORY_LABELS[item.category]}
                              {item.year ? ` • ${item.year}` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {notice && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-obsidian-850/90 px-3 py-2 text-xs text-zinc-400">
                  <span>{notice}</span>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="font-medium text-zinc-200 underline underline-offset-2 hover:text-white"
                  >
                    Configurações
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-zinc-400">
              <span>
                {notice ?? `Nenhum resultado encontrado para "${query.trim()}".`}
              </span>
              <div className="flex items-center gap-2">
                {needsTmdbKey && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white"
                  >
                    Configurar chave TMDB
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  <X className="h-3.5 w-3.5" />
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
