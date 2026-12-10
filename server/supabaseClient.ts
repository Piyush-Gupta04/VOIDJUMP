import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let envLoaded = false;

export function loadLocalEnvOnce(): void {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;

  try {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore local .env parse errors
  }
}

let cachedClient: SupabaseClient | null | undefined;
let activeKeyKind: 'service_role' | 'anon' | 'none' = 'none';

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  loadLocalEnvOnce();

  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const key = serviceKey || anonKey;

  if (!url || !key) {
    cachedClient = null;
    activeKeyKind = 'none';
    return null;
  }

  activeKeyKind = serviceKey ? 'service_role' : 'anon';
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedClient;
}

export function getSupabaseStatus(): {
  configured: boolean;
  keyMode: 'service_role' | 'anon' | 'none';
} {
  getSupabaseClient();
  return {
    configured: cachedClient !== null && cachedClient !== undefined,
    keyMode: activeKeyKind,
  };
}
