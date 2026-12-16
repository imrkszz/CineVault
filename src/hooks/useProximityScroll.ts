import { useEffect, useRef, type RefObject } from 'react';

export interface EdgeProximityResult {
  direction: -1 | 0 | 1;
  /** 0 at inner boundary of edge zone, 1 at the extreme edge */
  intensity: number;
}

/**
 * Pure helper computing edge-zone proximity for horizontal shelf scrolling.
 */
export function computeEdgeProximity(
  localX: number,
  containerWidth: number,
  edgeZoneRatio = 0.14
): EdgeProximityResult {
  if (containerWidth <= 0) return { direction: 0, intensity: 0 };
  const zonePx = Math.max(48, Math.min(180, containerWidth * edgeZoneRatio));

  if (localX <= zonePx) {
    const intensity = Math.max(0, Math.min(1, (zonePx - localX) / zonePx));
    return { direction: -1, intensity };
  }
  if (localX >= containerWidth - zonePx) {
    const distFromRight = containerWidth - localX;
    const intensity = Math.max(0, Math.min(1, (zonePx - distFromRight) / zonePx));
    return { direction: 1, intensity };
  }
  return { direction: 0, intensity: 0 };
}

/**
 * Detects vertical pointer traversal across categories so scrolling down/up
 * between shelves does not accidentally trigger horizontal edge scrolling.
 */
export function shouldCancelForVerticalTravel(params: {
  dx: number;
  dy: number;
  totalVerticalDrift: number;
}): boolean {
  const absX = Math.abs(params.dx);
  const absY = Math.abs(params.dy);
  if (Math.abs(params.totalVerticalDrift) > 18) return true;
  if (absY > 9 && absY > absX * 1.35) return true;
  return false;
}

export interface UseProximityScrollOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  /** Enabled only on desktop fine-pointer devices in Clean mode */
  enabled: boolean;
  /** Paused immediately while any card in the shelf is inflated (Stage 2) */
  paused: boolean;
  /** Dwell stability delay before horizontal scroll begins (250-300ms) */
  dwellMs?: number;
}

export function useProximityScroll({
  containerRef,
  enabled,
  paused,
  dwellMs = 275,
}: UseProximityScrollOptions) {
  const stateRef = useRef({
    direction: 0 as -1 | 0 | 1,
    intensity: 0,
    dwellStartedAt: 0,
    entryY: 0,
    lastX: 0,
    lastY: 0,
    active: false,
    rafId: null as number | null,
  });

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const el = containerRef.current;
    const st = stateRef.current;

    const stopLoop = () => {
      if (st.rafId !== null) {
        window.cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      st.active = false;
      st.direction = 0;
      st.intensity = 0;
      st.dwellStartedAt = 0;
    };

    if (!enabled || !el) {
      stopLoop();
      return;
    }

    const tick = () => {
      if (pausedRef.current || st.direction === 0) {
        st.rafId = null;
        st.active = false;
        return;
      }

      const now = performance.now();
      if (!st.active) {
        if (st.dwellStartedAt > 0 && now - st.dwellStartedAt >= dwellMs) {
          st.active = true;
        }
      }

      if (st.active) {
        const speed = 2.4 + 15.5 * st.intensity * st.intensity;
        el.scrollLeft += st.direction * speed;
      }

      st.rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (st.rafId === null) {
        st.rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || pausedRef.current) {
        stopLoop();
        return;
      }

      const rect = el.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const dx = localX - st.lastX;
      const dy = localY - st.lastY;
      st.lastX = localX;
      st.lastY = localY;

      // Only scroll if content actually overflows horizontally
      if (el.scrollWidth <= el.clientWidth + 4) {
        stopLoop();
        return;
      }

      const prox = computeEdgeProximity(localX, rect.width);
      if (prox.direction === 0) {
        stopLoop();
        return;
      }

      if (st.direction !== prox.direction) {
        st.direction = prox.direction;
        st.intensity = prox.intensity;
        st.dwellStartedAt = performance.now();
        st.entryY = localY;
        st.active = false;
        ensureLoop();
        return;
      }

      // Cancel / reset dwell if user is traveling vertically between categories
      if (
        !st.active &&
        shouldCancelForVerticalTravel({
          dx,
          dy,
          totalVerticalDrift: localY - st.entryY,
        })
      ) {
        st.dwellStartedAt = performance.now();
        st.entryY = localY;
        return;
      }

      if (st.active && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        stopLoop();
        return;
      }

      st.intensity = prox.intensity;
      ensureLoop();
    };

    const onPointerLeave = () => {
      stopLoop();
    };

    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('pointerleave', onPointerLeave);

    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
      stopLoop();
    };
  }, [containerRef, enabled, dwellMs]);

  // Immediately stop active loop when Stage 2 inflate pauses scrolling
  useEffect(() => {
    if (paused) {
      const st = stateRef.current;
      if (st.rafId !== null) {
        window.cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      st.active = false;
      st.dwellStartedAt = 0;
    }
  }, [paused]);
}
