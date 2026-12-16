import { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Film,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { MediaItem, WatchStatus } from '../types/media';
import { CATEGORY_LABELS, PRESET_QUICK_TAGS } from '../types/media';

interface DetailsSheetProps {
  item: MediaItem | null;
  customTags: string[];
  onClose: () => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<MediaItem, 'status' | 'rating' | 'tags' | 'review'>>
  ) => Promise<void>;
  onAddCustomTag: (tag: string) => Promise<string | null>;
  onRemove: (id: string) => Promise<void>;
}

function StarRatingInput({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const current = value ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1" role="group" aria-label="Avaliação em estrelas">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const isFull = current >= starIndex;
          const isHalf = !isFull && current >= starIndex - 0.5;
          return (
            <div key={starIndex} className="relative h-8 w-8">
              {/* Left half = X.5 */}
              <button
                type="button"
                aria-label={`Avaliar com ${starIndex - 0.5} estrelas`}
                onClick={() => onChange(starIndex - 0.5)}
                className="absolute inset-y-0 left-0 z-10 w-1/2 cursor-pointer focus:outline-none"
              />
              {/* Right half = X.0 */}
              <button
                type="button"
                aria-label={`Avaliar com ${starIndex} estrelas`}
                onClick={() => onChange(starIndex)}
                className="absolute inset-y-0 right-0 z-10 w-1/2 cursor-pointer focus:outline-none"
              />
              <div className="pointer-events-none flex h-full w-full items-center justify-center">
                <Star className="h-6 w-6 text-zinc-700" />
                {isFull && (
                  <Star className="absolute h-6 w-6 fill-vault-gold text-vault-gold" />
                )}
                {isHalf && (
                  <div className="absolute inset-0 overflow-hidden" style={{ width: '50%' }}>
                    <div className="flex h-8 w-8 items-center justify-center">
                      <Star className="h-6 w-6 fill-vault-gold text-vault-gold" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <span className="min-w-[3.2rem] text-sm font-semibold text-zinc-200">
        {value !== null ? `${value.toFixed(1)} / 5` : 'Sem nota'}
      </span>

      {value !== null && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
        >
          Limpar
        </button>
      )}
    </div>
  );
}

export function DetailsSheet({
  item,
  customTags,
  onClose,
  onUpdate,
  onAddCustomTag,
  onRemove,
}: DetailsSheetProps) {
  const [reviewDraft, setReviewDraft] = useState('');
  const [newTagText, setNewTagText] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (!item) return;
    setReviewDraft(item.review ?? '');
    setNewTagText('');
    setConfirmRemove(false);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const allTags = Array.from(
    new Set([...PRESET_QUICK_TAGS, ...customTags, ...item.tags])
  );

  const toggleStatus = (status: WatchStatus) => {
    void onUpdate(item.id, { status });
  };

  const toggleTag = (tag: string) => {
    const exists = item.tags.includes(tag);
    const nextTags = exists
      ? item.tags.filter((t) => t !== tag)
      : [...item.tags, tag];
    void onUpdate(item.id, { tags: nextTags });
  };

  const handleCreateCustomTag = async () => {
    const created = await onAddCustomTag(newTagText);
    if (!created) return;
    setNewTagText('');
    if (!item.tags.includes(created)) {
      await onUpdate(item.id, { tags: [...item.tags, created] });
    }
  };

  const [c1, c2] = item.palette;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${item.title}`}
      data-testid="details-sheet"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="vault-scroll relative max-h-[90vh] w-full animate-sheet-up overflow-y-auto rounded-t-3xl border border-zinc-800 bg-obsidian-900 shadow-2xl sm:max-w-2xl sm:animate-fade-in-up sm:rounded-3xl"
      >
        {/* Mobile grab handle */}
        <div className="sticky top-0 z-20 flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>

        {/* Soft poster-colored header tint */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-25"
          style={{
            background: `linear-gradient(135deg, rgba(${c1}, 0.65) 0%, rgba(${c2}, 0.35) 55%, transparent 100%)`,
          }}
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/80 bg-obsidian-950/80 text-zinc-300 backdrop-blur-md transition-colors hover:border-zinc-500 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative z-10 p-5 sm:p-6">
          {/* Header: Poster + Meta */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="h-48 w-32 shrink-0 self-center overflow-hidden rounded-2xl border border-zinc-800 bg-obsidian-800 shadow-xl sm:self-start">
              {item.posterUrl ? (
                <img
                  src={item.posterUrl}
                  alt={item.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-zinc-600">
                  <Film className="h-8 w-8" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 pr-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span className="rounded-full border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-0.5 font-medium text-zinc-200">
                  {CATEGORY_LABELS[item.category]}
                </span>
                {item.year && <span>{item.year}</span>}
              </div>

              <h2 className="mt-2 text-xl font-bold leading-tight text-white sm:text-2xl">
                {item.title}
              </h2>
              {item.originalTitle && (
                <p className="mt-0.5 text-xs text-zinc-400">
                  {item.originalTitle}
                </p>
              )}

              {item.genres.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {item.genres.map((g) => (
                    <span
                      key={g}
                      className="rounded-md bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-300"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}

              {/* Lean Status Switcher */}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => toggleStatus('want_to_watch')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                    item.status === 'want_to_watch'
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'border border-zinc-800 bg-obsidian-850 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Quero assistir</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleStatus('watched')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                    item.status === 'watched'
                      ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                      : 'border border-zinc-800 bg-obsidian-850 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Assistido</span>
                </button>
              </div>
            </div>
          </div>

          {/* Synopsis (ONLY shown here on click/tap) */}
          <div className="mt-5 rounded-2xl border border-zinc-800/80 bg-obsidian-850/70 p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Sinopse
            </h3>
            <p
              data-testid="details-synopsis"
              className="mt-1.5 text-sm leading-relaxed text-zinc-200"
            >
              {item.synopsis || 'Nenhuma sinopse cadastrada para este título.'}
            </p>
          </div>

          {/* Personal Rating (0.5 - 5.0 stars) */}
          <div className="mt-5">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Sua avaliação
            </h3>
            <StarRatingInput
              value={item.rating}
              onChange={(rating) => void onUpdate(item.id, { rating })}
            />
          </div>

          {/* Quick Tags + Custom Tag Creator */}
          <div className="mt-5">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Tags rápidas
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag) => {
                const active = item.tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-all ${
                      active
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'border border-zinc-800 bg-obsidian-850 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                value={newTagText}
                maxLength={28}
                onChange={(e) => setNewTagText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateCustomTag();
                  }
                }}
                placeholder="Criar tag personalizada..."
                className="w-48 rounded-xl border border-zinc-800 bg-obsidian-850 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCreateCustomTag()}
                disabled={!newTagText.trim()}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Adicionar</span>
              </button>
            </div>
          </div>

          {/* Short Personal Review */}
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Review curta pessoal
              </h3>
              <span className="text-[11px] text-zinc-500">
                {reviewDraft.length}/320
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={320}
              value={reviewDraft}
              onChange={(e) => setReviewDraft(e.target.value)}
              onBlur={() => {
                if (reviewDraft !== item.review) {
                  void onUpdate(item.id, { review: reviewDraft });
                }
              }}
              placeholder="Escreva uma nota rápida sobre o que achou..."
              className="w-full resize-none rounded-2xl border border-zinc-800 bg-obsidian-850 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
            />
          </div>

          {/* Footer Actions: Save review + Remove */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
            {!confirmRemove ? (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remover título</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-300">Confirmar remoção?</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onRemove(item.id);
                    onClose();
                  }}
                  className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
                >
                  Sim, remover
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(false)}
                  className="rounded-xl border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={async () => {
                if (reviewDraft !== item.review) {
                  await onUpdate(item.id, { review: reviewDraft });
                }
                onClose();
              }}
              className="rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
