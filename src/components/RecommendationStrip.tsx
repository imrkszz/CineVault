import { useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Film,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import type { RecommendationItem } from '../types/media';
import { CATEGORY_LABELS } from '../types/media';

interface RecommendationStripProps {
  sourceTitle: string | null;
  recommendations: RecommendationItem[];
  isLoading: boolean;
  onAddToWatchlist: (rec: RecommendationItem) => Promise<void>;
  onDismiss: (rec: RecommendationItem) => Promise<void>;
}

export function RecommendationStrip({
  sourceTitle,
  recommendations,
  isLoading,
  onAddToWatchlist,
  onDismiss,
}: RecommendationStripProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);

  if (!isLoading && recommendations.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Recomendações inspiradas no item recente"
      className="rounded-2xl border border-zinc-800/80 bg-obsidian-900/75 px-4 py-3.5 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-vault-gold">
            {isLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-zinc-400 sm:text-[11px]">
              Inspirado no que você adicionou recentemente
            </h2>
            {sourceTitle && (
              <p className="truncate text-sm font-medium text-zinc-200">
                Baseado em <span className="text-white">{sourceTitle}</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
        >
          <span>{collapsed ? 'Mostrar' : 'Ocultar'}</span>
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-3">
          {isLoading && recommendations.length === 0 ? (
            <div className="flex items-center gap-2 py-3 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
              <span>Buscando recomendações alinhadas ao estilo e sinopse…</span>
            </div>
          ) : (
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {recommendations.map((rec) => {
                const isAdding = addingId === rec.id;
                return (
                  <article
                    key={rec.id}
                    className="group relative flex w-72 shrink-0 gap-3 rounded-xl border border-zinc-800/80 bg-obsidian-850/90 p-2.5 transition-colors hover:border-zinc-700"
                  >
                    <button
                      type="button"
                      aria-label={`Dispensar ${rec.title}`}
                      onClick={() => void onDismiss(rec)}
                      className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>

                    <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                      {rec.posterUrl ? (
                        <img
                          src={rec.posterUrl}
                          alt={rec.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          <Film className="h-5 w-5" />
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-between pr-5">
                      <div>
                        <h3 className="truncate text-sm font-semibold text-zinc-100">
                          {rec.title}
                        </h3>
                        <p className="text-[11px] text-zinc-400">
                          {CATEGORY_LABELS[rec.category]}
                          {rec.year ? ` • ${rec.year}` : ''}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-300/90">
                          {rec.reason}
                        </p>
                      </div>

                      <div className="mt-2">
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={async () => {
                            setAddingId(rec.id);
                            try {
                              await onAddToWatchlist(rec);
                            } finally {
                              setAddingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-zinc-100/95 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-white disabled:opacity-60"
                        >
                          {isAdding ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <BookmarkPlus className="h-3 w-3" />
                          )}
                          <span>Quero assistir</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
