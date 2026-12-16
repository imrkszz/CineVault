import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEffectiveConfig } from './preferences';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

export function getSupabaseClient(): SupabaseClient | null {
  const { supabaseUrl: rawUrl, supabaseAnonKey } = getEffectiveConfig();
  const supabaseUrl = normalizeSupabaseUrl(rawUrl);
  if (!supabaseUrl || !supabaseAnonKey) {
    cachedClient = null;
    cachedKey = '';
    return null;
  }

  const nextKey = `${supabaseUrl}::${supabaseAnonKey}`;
  if (cachedClient && cachedKey === nextKey) {
    return cachedClient;
  }

  cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedKey = nextKey;
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  const { supabaseUrl, supabaseAnonKey } = getEffectiveConfig();
  return Boolean(supabaseUrl && supabaseAnonKey);
}
