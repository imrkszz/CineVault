import { useEffect, useRef, useState } from 'react';
import { Bookmark, CheckCircle2, Film, Star } from 'lucide-react';
import { useAmbientGlow } from '../hooks/useAmbientGlow';
import { triggerLightHaptic } from '../hooks/usePointerCapabilities';
import type { MediaItem } from '../types/media';

export const STAGE2_DWELL_MS = 500;
export const STAGE2_SCALE = 1.2;
export const STAGE1_SCALE = 1.04;

/**
 * Pure helper computing smooth horizontal neighbor displacement (px)
 * when another card in the same rail/row enters Stage 2 inflate.
 */
export function computeNeighborPushPx(
  cardIndex: number,
  inflatedIndex: number | null,
  pushDistancePx = 24
): number {
  if (inflatedIndex === null || inflatedIndex === cardIndex) return 0;
  return cardIndex < inflatedIndex ? -pushDistancePx : pushDistancePx;
}

interface MediaCardProps {
  item: MediaItem;
  index: number;
  inflatedIndex: number | null;
  canHoverFine: boolean;
  pushDistancePx?: number;
  layout?: 'shelf' | 'grid';
  onInflateChange: (index: number, inflated: boolean) => void;
  onSelect: (item: MediaItem) => void;
}

export function MediaCard({
  item,
  index,
  inflatedIndex,
  canHoverFine,
  pushDistancePx = 24,
  layout = 'shelf',
  onInflateChange,
  onSelect,
}: MediaCardProps) {
  const { setGlow, pulseTouchGlow, clearGlow } = useAmbientGlow();
  const [hoverStage, setHoverStage] = useState<0 | 1 | 2>(0);
  const dwellTimerRef = useRef<number | null>(null);

  const clearDwellTimer = () => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearDwellTimer();
    };
  }, []);

  // Ensure Stage 2 clears cleanly if pointer capability switches to touch
  useEffect(() => {
    if (!canHoverFine && hoverStage !== 0) {
      clearDwellTimer();
      setHoverStage(0);
      onInflateChange(index, false);
    }
  }, [canHoverFine, hoverStage, index, onInflateChange]);

  const handlePointerEnter = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Strictly desktop fine-pointer only; completely disabled on touch/mobile
    if (!canHoverFine || e.pointerType === 'touch') return;

    clearDwellTimer();
    setHoverStage(1);
    setGlow(item.palette, 'subtle');

    dwellTimerRef.current = window.setTimeout(() => {
      dwellTimerRef.current = null;
      setHoverStage(2);
      onInflateChange(index, true);
      setGlow(item.palette, 'moderate');
    }, STAGE2_DWELL_MS);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canHoverFine || e.pointerType === 'touch') return;

    clearDwellTimer();
    if (hoverStage === 2) {
      onInflateChange(index, false);
    }
    setHoverStage(0);
    clearGlow();
  };

  const handleClick = () => {
    clearDwellTimer();
    if (!canHoverFine) {
      void triggerLightHaptic();
      pulseTouchGlow(item.palette, 720);
    } else if (hoverStage === 2) {
      onInflateChange(index, false);
      setHoverStage(0);
    }
    onSelect(item);
  };

  const isStage2 = canHoverFine && hoverStage === 2;
  const isStage1 = canHoverFine && hoverStage === 1;
  const pushPx = canHoverFine
    ? computeNeighborPushPx(index, inflatedIndex, pushDistancePx)
    : 0;

  const scale = isStage2 ? STAGE2_SCALE : isStage1 ? STAGE1_SCALE : 1;
  const [c1] = item.palette;

  const widthClass =
    layout === 'shelf' ? 'w-[144px] sm:w-[168px] shrink-0' : 'w-full';

  return (
    <button
      type="button"
      data-testid={`media-card-${item.id}`}
      data-hover-stage={hoverStage}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      style={{
        transform: `translate3d(${pushPx}px, 0, 0) scale(${scale})`,
        zIndex: isStage2 ? 30 : isStage1 ? 15 : 1,
        borderColor: isStage2
          ? `rgba(${c1}, 0.55)`
          : isStage1
            ? `rgba(${c1}, 0.34)`
            : undefined,
      }}
      className={`media-card-motion group relative flex flex-col rounded-2xl border border-zinc-800/80 bg-obsidian-850 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 ${widthClass} ${
        !canHoverFine ? 'active:scale-[0.98]' : ''
      } ${
        isStage2
          ? 'shadow-card-stage2'
          : isStage1
            ? 'shadow-card-stage1'
            : 'shadow-card-idle'
      }`}
    >
      {/* 2:3 Poster Cover — NEVER shows synopsis on card */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-t-2xl bg-obsidian-900">
        {item.posterUrl ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            draggable={false}
            className="h-full w-full object-cover transition-transform duration-300"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-zinc-900 to-obsidian-950 p-3 text-center text-zinc-600">
            <Film className="h-7 w-7" />
            <span className="line-clamp-2 text-[11px] font-medium text-zinc-400">
              {item.title}
            </span>
          </div>
        )}

        {/* Top-left lean status pill */}
        <div className="absolute left-2 top-2">
          {item.status === 'watched' ? (
            <span
              title="Assistido"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-obsidian-950/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-md"
            >
              <CheckCircle2 className="h-2.5 w-2.5" />
              <span>Assistido</span>
            </span>
          ) : (
            <span
              title="Quero assistir"
              className="inline-flex items-center gap-1 rounded-full border border-zinc-600/50 bg-obsidian-950/85 px-2 py-0.5 text-[10px] font-medium text-zinc-200 backdrop-blur-md"
            >
              <Bookmark className="h-2.5 w-2.5" />
              <span>Quero</span>
            </span>
          )}
        </div>

        {/* Bottom-right rating badge when rated */}
        {item.rating !== null && (
          <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-obsidian-950/85 px-2 py-0.5 text-[11px] font-semibold text-vault-gold backdrop-blur-md">
            <Star className="h-3 w-3 fill-vault-gold text-vault-gold" />
            <span>{item.rating.toFixed(1)}</span>
          </div>
        )}

        {/* Subtle bottom gradient for polish */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-obsidian-850/80 to-transparent" />
      </div>

      {/* Crisp Footer: Title & Year only (no synopsis, no clipping on Stage 2) */}
      <div className="flex flex-col gap-0.5 px-2.5 py-2.5">
        <h3 className="truncate text-[13px] font-semibold leading-tight text-zinc-100">
          {item.title}
        </h3>
        <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
          <span>{item.year ?? '—'}</span>
          {item.tags.length > 0 && (
            <span className="truncate text-[10px] text-zinc-500">
              {item.tags[0]}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
