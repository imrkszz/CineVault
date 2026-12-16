import { useAmbientGlow } from '../hooks/useAmbientGlow';

/**
 * Renders discreet, GPU-composited edge/corner ambient light derived from the focused poster palette.
 * - Stage 1 hover & Touch tap: very faint (opacity ~0.13)
 * - Stage 2 inflate dwell: moderate/soft (opacity ~0.24) — never harsh or fatiguing
 */
export function AmbientGlowOverlay() {
  const { state } = useAmbientGlow();
  const [c1, c2] = state.palette;

  const opacity =
    state.intensity === 'moderate'
      ? 0.24
      : state.intensity === 'subtle'
        ? 0.13
        : 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500 ease-out"
      style={{ opacity }}
    >
      {/* Top-left corner */}
      <div
        className="absolute -left-24 -top-24 h-[44vh] w-[44vw] rounded-full blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, rgba(${c1}, 0.82) 0%, rgba(${c1}, 0.22) 45%, transparent 72%)`,
        }}
      />
      {/* Top-right corner */}
      <div
        className="absolute -right-24 -top-20 h-[40vh] w-[42vw] rounded-full blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, rgba(${c2}, 0.72) 0%, rgba(${c2}, 0.18) 45%, transparent 72%)`,
        }}
      />
      {/* Bottom-left corner */}
      <div
        className="absolute -bottom-24 -left-24 h-[38vh] w-[40vw] rounded-full blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, rgba(${c2}, 0.65) 0%, rgba(${c2}, 0.14) 45%, transparent 72%)`,
        }}
      />
      {/* Bottom-right corner */}
      <div
        className="absolute -bottom-24 -right-24 h-[42vh] w-[44vw] rounded-full blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, rgba(${c1}, 0.75) 0%, rgba(${c1}, 0.18) 45%, transparent 72%)`,
        }}
      />
      {/* Subtle perimeter edge veil */}
      <div
        className="absolute inset-0 transition-all duration-700"
        style={{
          boxShadow: `inset 0 0 85px rgba(${c1}, 0.34), inset 0 0 36px rgba(${c2}, 0.22)`,
        }}
      />
    </div>
  );
}
