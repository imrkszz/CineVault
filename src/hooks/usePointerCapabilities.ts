import { useEffect, useState } from 'react';

export interface PointerCapabilities {
  /** True on desktop devices with fine mouse/trackpad hover support */
  canHoverFine: boolean;
  /** True on touch-primary / coarse-pointer devices (mobile / Android) */
  isTouchPrimary: boolean;
}

function detectCapabilities(): PointerCapabilities {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { canHoverFine: true, isTouchPrimary: false };
  }
  const canHoverFine = window.matchMedia(
    '(hover: hover) and (pointer: fine)'
  ).matches;
  const isTouchPrimary =
    !canHoverFine || window.matchMedia('(pointer: coarse)').matches;
  return { canHoverFine, isTouchPrimary };
}

export function usePointerCapabilities(): PointerCapabilities {
  const [caps, setCaps] = useState<PointerCapabilities>(detectCapabilities);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mqHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    const mqCoarse = window.matchMedia('(pointer: coarse)');
    const update = () => setCaps(detectCapabilities());

    mqHover.addEventListener?.('change', update);
    mqCoarse.addEventListener?.('change', update);
    return () => {
      mqHover.removeEventListener?.('change', update);
      mqCoarse.removeEventListener?.('change', update);
    };
  }, []);

  return caps;
}

/**
 * Fires light haptic feedback on Android (Capacitor) or brief vibration on supported mobile browsers.
 */
export async function triggerLightHaptic(): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: ImpactStyle.Light });
      return;
    }
  } catch {
    // Web fallback below
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(10);
    } catch {
      // Ignore browser vibration restrictions
    }
  }
}
