import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DetailsSheet } from '../components/DetailsSheet';
import {
  computeNeighborPushPx,
  MediaCard,
  STAGE2_DWELL_MS,
} from '../components/MediaCard';
import {
  computeEdgeProximity,
  shouldCancelForVerticalTravel,
} from '../hooks/useProximityScroll';
import type { MediaItem } from '../types/media';

const SAMPLE_ITEM: MediaItem = {
  id: 'item-1',
  externalId: '154587',
  source: 'anilist',
  category: 'anime',
  title: 'Sousou no Frieren',
  year: 2023,
  posterUrl: null,
  palette: ['110, 145, 220', '160, 110, 230'],
  synopsis: 'SINOPSE_EXCLUSIVA_DO_MODAL_SECRETA',
  genres: ['Fantasia', 'Drama'],
  status: 'watched',
  rating: 5.0,
  tags: ['Obra-prima'],
  review: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  syncPending: 0,
};

describe('Interaction Guards — Synopsis on click only, Stage 2 push, Touch & Proximity Scroll', () => {
  it('NEVER shows synopsis on card (idle, Stage 1, or Stage 2), only in DetailsSheet on click', () => {
    vi.useFakeTimers();
    const onInflate = vi.fn();
    const onSelect = vi.fn();

    render(
      <MediaCard
        item={SAMPLE_ITEM}
        index={1}
        inflatedIndex={null}
        canHoverFine={true}
        onInflateChange={onInflate}
        onSelect={onSelect}
      />
    );

    const card = screen.getByTestId('media-card-item-1');
    expect(screen.queryByText(/SINOPSE_EXCLUSIVA_DO_MODAL_SECRETA/)).toBeNull();

    // Enter Stage 1
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    expect(card.getAttribute('data-hover-stage')).toBe('1');
    expect(screen.queryByText(/SINOPSE_EXCLUSIVA_DO_MODAL_SECRETA/)).toBeNull();

    // Dwell 500ms -> Stage 2 inflate
    act(() => {
      vi.advanceTimersByTime(STAGE2_DWELL_MS);
    });
    expect(card.getAttribute('data-hover-stage')).toBe('2');
    expect(onInflate).toHaveBeenCalledWith(1, true);
    expect(screen.queryByText(/SINOPSE_EXCLUSIVA_DO_MODAL_SECRETA/)).toBeNull();

    // Click triggers DetailsSheet
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_ITEM);
    vi.useRealTimers();

    // DetailsSheet reveals synopsis
    render(
      <DetailsSheet
        item={SAMPLE_ITEM}
        customTags={[]}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        onAddCustomTag={vi.fn()}
        onRemove={vi.fn()}
      />
    );
    expect(screen.getByTestId('details-synopsis')).toHaveTextContent(
      'SINOPSE_EXCLUSIVA_DO_MODAL_SECRETA'
    );
  });

  it('disables hover stages and inflate completely on Touch devices', () => {
    vi.useFakeTimers();
    const onInflate = vi.fn();

    render(
      <MediaCard
        item={SAMPLE_ITEM}
        index={0}
        inflatedIndex={null}
        canHoverFine={false}
        onInflateChange={onInflate}
        onSelect={vi.fn()}
      />
    );

    const card = screen.getByTestId('media-card-item-1');
    fireEvent.pointerEnter(card, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(card.getAttribute('data-hover-stage')).toBe('0');
    expect(onInflate).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('computes symmetric neighbor push displacement around the inflated card', () => {
    expect(computeNeighborPushPx(0, 2, 24)).toBe(-24);
    expect(computeNeighborPushPx(1, 2, 24)).toBe(-24);
    expect(computeNeighborPushPx(2, 2, 24)).toBe(0);
    expect(computeNeighborPushPx(3, 2, 24)).toBe(24);
    expect(computeNeighborPushPx(1, null, 24)).toBe(0);
  });

  it('computes edge proximity zones and cancels for vertical traversal between shelves', () => {
    const leftEdge = computeEdgeProximity(10, 1000);
    expect(leftEdge.direction).toBe(-1);
    expect(leftEdge.intensity).toBeGreaterThan(0.8);

    const center = computeEdgeProximity(500, 1000);
    expect(center.direction).toBe(0);

    const rightEdge = computeEdgeProximity(990, 1000);
    expect(rightEdge.direction).toBe(1);
    expect(rightEdge.intensity).toBeGreaterThan(0.8);

    // Moving downward across categories should cancel dwell
    expect(
      shouldCancelForVerticalTravel({ dx: 2, dy: 14, totalVerticalDrift: 14 })
    ).toBe(true);
    expect(
      shouldCancelForVerticalTravel({ dx: 1, dy: 2, totalVerticalDrift: 22 })
    ).toBe(true);
    // Steady near edge should NOT cancel
    expect(
      shouldCancelForVerticalTravel({ dx: 2, dy: 1, totalVerticalDrift: 3 })
    ).toBe(false);
  });
});
