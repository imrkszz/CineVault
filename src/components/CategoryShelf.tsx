import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useProximityScroll } from '../hooks/useProximityScroll';
import type { MediaCategory, MediaItem, ScrollMode } from '../types/media';
import { CATEGORY_LABELS } from '../types/media';
import { MediaCard } from './MediaCard';

interface CategoryShelfProps {
  category: MediaCategory;
  items: MediaItem[];
  scrollMode: ScrollMode;
  canHoverFine: boolean;
  onSelectItem: (item: MediaItem) => void;
  onFocusCategory?: (category: MediaCategory) => void;
}

export function CategoryShelf({
  category,
  items,
  scrollMode,
  canHoverFine,
  onSelectItem,
  onFocusCategory,
}: CategoryShelfProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [inflatedIndex, setInflatedIndex] = useState<number | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState({
    hasOverflow: false,
    thumbWidthPct: 100,
    thumbLeftPct: 0,
  });
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startScrollLeft: number;
  }>({ dragging: false, startX: 0, startScrollLeft: 0 });

  const isCleanDesktop = canHoverFine && scrollMode === 'clean';
  const showManualBar = canHoverFine && scrollMode === 'manual';

  // Edge-proximity horizontal scrolling (Desktop + Clean mode only; pauses when inflated)
  useProximityScroll({
    containerRef: railRef,
    enabled: isCleanDesktop,
    paused: inflatedIndex !== null,
    dwellMs: 275,
  });

  const handleInflateChange = useCallback((idx: number, inflated: boolean) => {
    setInflatedIndex((prev) => {
      if (inflated) return idx;
      return prev === idx ? null : prev;
    });
  }, []);

  const syncScrollMetrics = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const { scrollWidth, clientWidth, scrollLeft } = el;
    const maxScroll = scrollWidth - clientWidth;
    if (maxScroll <= 4) {
      setScrollMetrics({
        hasOverflow: false,
        thumbWidthPct: 100,
        thumbLeftPct: 0,
      });
      return;
    }
    const thumbWidthPct = Math.max(14, (clientWidth / scrollWidth) * 100);
    const travelPct = 100 - thumbWidthPct;
    const thumbLeftPct = (scrollLeft / maxScroll) * travelPct;
    setScrollMetrics({
      hasOverflow: true,
      thumbWidthPct,
      thumbLeftPct,
    });
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    syncScrollMetrics();

    const onScroll = () => syncScrollMetrics();
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncScrollMetrics);
      ro.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [items.length, syncScrollMetrics]);

  // Manual track click -> jump smoothly to clicked position
  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = railRef.current;
    const track = trackRef.current;
    if (!el || !track || dragStateRef.current.dragging) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const maxScroll = el.scrollWidth - el.clientWidth;
    el.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  };

  // Manual thumb drag with pointer capture
  const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = railRef.current;
    if (!el) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
  };

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const el = railRef.current;
    const track = trackRef.current;
    if (!el || !track) return;
    const trackWidth = track.clientWidth;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (trackWidth <= 0 || maxScroll <= 0) return;

    const thumbPx = (scrollMetrics.thumbWidthPct / 100) * trackWidth;
    const usableTrack = Math.max(1, trackWidth - thumbPx);
    const dx = e.clientX - dragStateRef.current.startX;
    el.scrollLeft =
      dragStateRef.current.startScrollLeft + (dx / usableTrack) * maxScroll;
  };

  const handleThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    window.setTimeout(() => {
      dragStateRef.current.dragging = false;
    }, 0);
  };

  const nudgeScroll = (delta: number) => {
    railRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (items.length === 0) return null;

  return (
    <section
      aria-label={CATEGORY_LABELS[category]}
      data-testid={`shelf-${category}`}
      className="relative"
    >
      {/* Shelf Header */}
      <div className="mb-1 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-bold tracking-tight text-white sm:text-lg">
            {CATEGORY_LABELS[category]}
          </h2>
          <span className="rounded-full bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
            {items.length}
          </span>
          {isCleanDesktop && scrollMetrics.hasOverflow && (
            <span className="hidden text-[11px] text-zinc-500 lg:inline">
              Modo Clean • aproxime o mouse das bordas
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {showManualBar && scrollMetrics.hasOverflow && (
            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                aria-label={`Rolar ${CATEGORY_LABELS[category]} para a esquerda`}
                onClick={() => nudgeScroll(-360)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-obsidian-850 text-zinc-400 transition-colors hover:border-zinc-600 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Rolar ${CATEGORY_LABELS[category]} para a direita`}
                onClick={() => nudgeScroll(360)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-obsidian-850 text-zinc-400 transition-colors hover:border-zinc-600 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {onFocusCategory && (
            <button
              type="button"
              onClick={() => onFocusCategory(category)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100"
            >
              Ver todos
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Scroll Container with generous vertical padding for Stage 2 inflate clearance */}
      <div className="relative">
        <div
          ref={railRef}
          onPointerLeave={() => setInflatedIndex(null)}
          className={`no-scrollbar flex items-start gap-4 overflow-x-auto px-5 sm:gap-5 ${
            canHoverFine ? 'py-8' : 'py-3'
          }`}
          style={{
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {items.map((item, idx) => (
            <MediaCard
              key={item.id}
              item={item}
              index={idx}
              inflatedIndex={inflatedIndex}
              canHoverFine={canHoverFine}
              pushDistancePx={24}
              layout="shelf"
              onInflateChange={handleInflateChange}
              onSelect={onSelectItem}
            />
          ))}
        </div>

        {/* Manual Draggable / Clickable Horizontal Bar (Default Mode on Desktop) */}
        {showManualBar && scrollMetrics.hasOverflow && (
          <div
            data-testid={`manual-scrollbar-${category}`}
            className="mx-5 mt-0.5 flex items-center gap-3"
          >
            <div
              ref={trackRef}
              onClick={handleTrackClick}
              role="slider"
              aria-label={`Barra manual de ${CATEGORY_LABELS[category]}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(scrollMetrics.thumbLeftPct)}
              tabIndex={0}
              className="relative h-2.5 flex-1 cursor-pointer rounded-full border border-zinc-800/90 bg-obsidian-850/90 transition-colors hover:border-zinc-700"
            >
              <div
                onPointerDown={handleThumbPointerDown}
                onPointerMove={handleThumbPointerMove}
                onPointerUp={handleThumbPointerUp}
                onPointerCancel={handleThumbPointerUp}
                style={{
                  width: `${scrollMetrics.thumbWidthPct}%`,
                  left: `${scrollMetrics.thumbLeftPct}%`,
                }}
                className="absolute inset-y-0 cursor-grab rounded-full bg-zinc-400/70 transition-colors hover:bg-zinc-200 active:cursor-grabbing active:bg-white"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
