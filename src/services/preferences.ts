import type { DevicePreferences, ScrollMode } from '../types/media';

const STORAGE_KEY = 'cinevault_device_prefs_v1';

type Listener = (prefs: DevicePreferences) => void;
const listeners = new Set<Listener>();

function envValue(key: string, fallback = ''): string {
  try {
    const val = (import.meta.env as Record<string, string | undefined>)[key];
    return typeof val === 'string' ? val.trim() : fallback;
  } catch {
    return fallback;
  }
}

export function getDefaultPreferences(): DevicePreferences {
  return {
    scrollMode: 'manual',
    tmdbApiKey: '',
    geminiApiKey: '',
    geminiModel: envValue('VITE_GEMINI_MODEL', 'gemini-flash-lite-latest'),
    groqApiKey: '',
    groqModel: envValue('VITE_GROQ_MODEL', 'openai/gpt-oss-20b'),
    supabaseUrl: '',
    supabaseAnonKey: '',
  };
}

export function loadDevicePreferences(): DevicePreferences {
  const defaults = getDefaultPreferences();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DevicePreferences>;
    return {
      ...defaults,
      ...parsed,
      scrollMode: parsed.scrollMode === 'clean' ? 'clean' : 'manual',
    };
  } catch {
    return defaults;
  }
}

export function saveDevicePreferences(
  patch: Partial<DevicePreferences>
): DevicePreferences {
  const next: DevicePreferences = {
    ...loadDevicePreferences(),
    ...patch,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  listeners.forEach((fn) => fn(next));
  return next;
}

export function setScrollMode(scrollMode: ScrollMode): DevicePreferences {
  return saveDevicePreferences({ scrollMode });
}

export function resetApiOverrides(): DevicePreferences {
  return saveDevicePreferences({
    tmdbApiKey: '',
    geminiApiKey: '',
    geminiModel: envValue('VITE_GEMINI_MODEL', 'gemini-flash-lite-latest'),
    groqApiKey: '',
    groqModel: envValue('VITE_GROQ_MODEL', 'openai/gpt-oss-20b'),
    supabaseUrl: '',
    supabaseAnonKey: '',
  });
}

export function subscribePreferences(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Resolves effective runtime credentials (local override takes precedence over .env).
 */
export function getEffectiveConfig() {
  const prefs = loadDevicePreferences();
  const cooldownMsRaw = Number(envValue('VITE_AI_FALLBACK_COOLDOWN_MS', '45000'));
  const cooldownMs =
    Number.isFinite(cooldownMsRaw) && cooldownMsRaw >= 30000 && cooldownMsRaw <= 120000
      ? cooldownMsRaw
      : 45000;

  return {
    scrollMode: prefs.scrollMode,
    tmdbApiKey: prefs.tmdbApiKey.trim() || envValue('VITE_TMDB_API_KEY'),
    geminiApiKey: prefs.geminiApiKey.trim() || envValue('VITE_GEMINI_API_KEY'),
    geminiModel:
      prefs.geminiModel.trim() ||
      envValue('VITE_GEMINI_MODEL', 'gemini-flash-lite-latest'),
    groqApiKey: prefs.groqApiKey.trim() || envValue('VITE_GROQ_API_KEY'),
    groqModel:
      prefs.groqModel.trim() || envValue('VITE_GROQ_MODEL', 'openai/gpt-oss-20b'),
    supabaseUrl: prefs.supabaseUrl.trim() || envValue('VITE_SUPABASE_URL'),
    supabaseAnonKey:
      prefs.supabaseAnonKey.trim() || envValue('VITE_SUPABASE_ANON_KEY'),
    aiFallbackCooldownMs: cooldownMs,
  };
}
