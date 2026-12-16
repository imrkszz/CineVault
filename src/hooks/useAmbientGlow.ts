import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type GlowIntensity = 'idle' | 'subtle' | 'moderate';

export interface AmbientGlowState {
  palette: [string, string];
  intensity: GlowIntensity;
}

interface AmbientGlowContextValue {
  state: AmbientGlowState;
  setGlow: (palette: [string, string], intensity: GlowIntensity) => void;
  pulseTouchGlow: (palette: [string, string], durationMs?: number) => void;
  clearGlow: () => void;
}

const DEFAULT_PALETTE: [string, string] = ['99, 102, 241', '56, 189, 248'];

const AmbientGlowContext = createContext<AmbientGlowContextValue>({
  state: { palette: DEFAULT_PALETTE, intensity: 'idle' },
  setGlow: () => {},
  pulseTouchGlow: () => {},
  clearGlow: () => {},
});

export function useAmbientGlowController() {
  const [state, setState] = useState<AmbientGlowState>({
    palette: DEFAULT_PALETTE,
    intensity: 'idle',
  });
  const pulseTimerRef = useRef<number | null>(null);

  const clearPulseTimer = () => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
  };

  const setGlow = useCallback(
    (palette: [string, string], intensity: GlowIntensity) => {
      clearPulseTimer();
      setState({ palette, intensity });
    },
    []
  );

  const clearGlow = useCallback(() => {
    clearPulseTimer();
    setState((prev) =>
      prev.intensity === 'idle' ? prev : { ...prev, intensity: 'idle' }
    );
  }, []);

  const pulseTouchGlow = useCallback(
    (palette: [string, string], durationMs = 720) => {
      clearPulseTimer();
      setState({ palette, intensity: 'subtle' });
      pulseTimerRef.current = window.setTimeout(() => {
        pulseTimerRef.current = null;
        setState((prev) => ({ ...prev, intensity: 'idle' }));
      }, durationMs);
    },
    []
  );

  useEffect(() => clearPulseTimer, []);

  return { state, setGlow, pulseTouchGlow, clearGlow };
}

export { AmbientGlowContext };

export function useAmbientGlow() {
  return useContext(AmbientGlowContext);
}
