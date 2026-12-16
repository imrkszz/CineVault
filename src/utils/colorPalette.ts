const FALLBACK_PALETTES: [string, string][] = [
  ['99, 102, 241', '56, 189, 248'],
  ['244, 114, 182', '168, 85, 247'],
  ['245, 158, 11', '244, 63, 94'],
  ['52, 211, 153', '14, 165, 233'],
  ['129, 140, 248', '192, 132, 252'],
  ['251, 146, 60', '234, 179, 8'],
  ['45, 212, 191', '99, 102, 241'],
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function getFallbackPalette(seed: string): [string, string] {
  const index = hashString(seed || 'cinevault') % FALLBACK_PALETTES.length;
  return FALLBACK_PALETTES[index];
}

/**
 * Clamp RGB values so ambient edge glow stays tasteful and legible on dark obsidian surfaces.
 */
function normalizeGlowRgb(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);

  // Avoid murky gray/muddy colors by gently lifting luminance & saturation
  let nr = r;
  let ng = g;
  let nb = b;

  if (max < 90) {
    const boost = 115 / Math.max(max, 24);
    nr = Math.min(235, Math.round(nr * boost));
    ng = Math.min(235, Math.round(ng * boost));
    nb = Math.min(235, Math.round(nb * boost));
  }

  if (max - min < 22) {
    // Almost grayscale -> give a refined cool-silver/indigo tint
    return '138, 154, 184';
  }

  return `${Math.min(240, Math.max(30, Math.round(nr)))}, ${Math.min(240, Math.max(30, Math.round(ng)))}, ${Math.min(240, Math.max(30, Math.round(nb)))}`;
}

/**
 * Builds a harmonized two-color RGB palette from a hex accent color (such as AniList coverImage.color).
 */
export function paletteFromHex(hex: string): [string, string] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const primary = normalizeGlowRgb(r, g, b);
  // Subtle shifted secondary tone for ambient depth
  const secondary = normalizeGlowRgb(
    Math.min(255, Math.round(r * 0.78 + b * 0.28)),
    Math.min(255, Math.round(g * 0.82 + r * 0.2)),
    Math.min(255, Math.round(b * 0.78 + g * 0.28))
  );
  return [primary, secondary];
}

const NON_CORS_IMAGE_HOSTS = ['s4.anilist.co', 'cdn.myanimelist.net'];

function isNonCorsImageHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return NON_CORS_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Extracts a two-color palette from a poster image using an offscreen 24x36 canvas
 * or directly from a server-provided accent hex (avoiding unnecessary CORS errors).
 */
export async function extractPosterPalette(
  posterUrl: string | null | undefined,
  seed: string,
  accentHex?: string | null
): Promise<[string, string]> {
  if (accentHex) {
    const fromHex = paletteFromHex(accentHex);
    if (fromHex) return fromHex;
  }

  const fallback = getFallbackPalette(seed);
  if (
    !posterUrl ||
    isNonCorsImageHost(posterUrl) ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return fallback;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timer = window.setTimeout(() => {
      resolve(fallback);
    }, 3500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const w = 24;
        const h = 36;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        let topR = 0;
        let topG = 0;
        let topB = 0;
        let topWeight = 0;

        let botR = 0;
        let botG = 0;
        let botB = 0;
        let botWeight = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a < 180) continue;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

            // Favor vibrant mid-tones over near-black or pure-white pixels
            if (lum < 0.08 || lum > 0.94) continue;
            const weight = 0.25 + sat * 2.2;

            if (y < h / 2) {
              topR += r * weight;
              topG += g * weight;
              topB += b * weight;
              topWeight += weight;
            } else {
              botR += r * weight;
              botG += g * weight;
              botB += b * weight;
              botWeight += weight;
            }
          }
        }

        if (topWeight < 1 || botWeight < 1) {
          resolve(fallback);
          return;
        }

        const primary = normalizeGlowRgb(
          topR / topWeight,
          topG / topWeight,
          topB / topWeight
        );
        const secondary = normalizeGlowRgb(
          botR / botWeight,
          botG / botWeight,
          botB / botWeight
        );

        resolve([primary, secondary]);
      } catch {
        // Canvas tainted by CORS
        resolve(fallback);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(fallback);
    };

    img.src = posterUrl;
  });
}
