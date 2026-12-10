import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let envLoaded = false;

export interface SupabaseDiagnosticTrace {
  timestamp: string;
  method: string;
  url: string;
  httpStatus: number | null;
  statusText: string | null;
  responseBody: string | null;
  errorObject: Record<string, unknown> | null;
  stack: string | null;
  cause: unknown;
}

export interface SupabaseDiagnosticsInfo {
  hasSupabaseUrl: boolean;
  hasServiceRoleKey: boolean;
  hasAnonKey: boolean;
  keyMode: 'service_role' | 'anon' | 'none';
  configured: boolean;
  hostname: string | null;
  urlValid: boolean;
  urlParseError: string | null;
}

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

export function serializeErrorDetails(err: unknown, depth = 0): unknown {
  if (err === null || err === undefined) return err;
  if (depth > 5) return '[Max cause depth reached]';
  if (typeof err !== 'object') return err;

  const obj = err as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  if (err instanceof Error) {
    out.name = err.name;
    out.message = err.message;
    if (err.stack) out.stack = err.stack;
  }

  for (const key of Object.getOwnPropertyNames(obj)) {
    if (key === 'cause' || key === 'stack' || key === 'name' || key === 'message') continue;
    const val = obj[key];
    out[key] = typeof val === 'object' && val !== null ? serializeErrorDetails(val, depth + 1) : val;
  }

  if ('cause' in obj && obj.cause !== undefined) {
    out.cause = serializeErrorDetails(obj.cause, depth + 1);
  }

  return out;
}

let cachedClient: SupabaseClient | null | undefined;
let activeKeyKind: 'service_role' | 'anon' | 'none' = 'none';
let lastTrace: SupabaseDiagnosticTrace | null = null;

export function getLastSupabaseTrace(): SupabaseDiagnosticTrace | null {
  return lastTrace;
}

const diagnosticFetch: typeof fetch = async (input, init) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const timestamp = new Date().toISOString();

  try {
    const response = await globalThis.fetch(input, init);
    let responseBody: string | null = null;
    if (!response.ok) {
      try {
        responseBody = (await response.clone().text()).slice(0, 4000);
      } catch (bodyErr) {
        responseBody = `[Failed to read response body: ${String(bodyErr)}]`;
      }
    }

    lastTrace = {
      timestamp,
      method,
      url,
      httpStatus: response.status,
      statusText: response.statusText,
      responseBody,
      errorObject: null,
      stack: null,
      cause: null,
    };
    return response;
  } catch (err) {
    const serialized = serializeErrorDetails(err);
    const errRecord =
      serialized && typeof serialized === 'object'
        ? (serialized as Record<string, unknown>)
        : { rawError: String(err) };

    lastTrace = {
      timestamp,
      method,
      url,
      httpStatus: null,
      statusText: null,
      responseBody: null,
      errorObject: errRecord,
      stack: err instanceof Error ? (err.stack ?? null) : null,
      cause:
        err && typeof err === 'object' && 'cause' in err
          ? serializeErrorDetails((err as { cause?: unknown }).cause)
          : null,
    };
    throw err;
  }
};

export function getSupabaseDiagnostics(): SupabaseDiagnosticsInfo {
  loadLocalEnvOnce();
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const hasSupabaseUrl = url.length > 0;
  const hasServiceRoleKey = serviceKey.length > 0;
  const hasAnonKey = anonKey.length > 0;
  const keyMode: 'service_role' | 'anon' | 'none' = hasServiceRoleKey
    ? 'service_role'
    : hasAnonKey
      ? 'anon'
      : 'none';

  let hostname: string | null = null;
  let urlValid = false;
  let urlParseError: string | null = null;

  if (hasSupabaseUrl) {
    try {
      const parsed = new URL(url);
      hostname = parsed.hostname;
      urlValid = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (err) {
      urlParseError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    hasSupabaseUrl,
    hasServiceRoleKey,
    hasAnonKey,
    keyMode,
    configured: hasSupabaseUrl && urlValid && keyMode !== 'none',
    hostname,
    urlValid,
    urlParseError,
  };
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const diag = getSupabaseDiagnostics();
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const key = serviceKey || anonKey;

  if (!url || !key || !diag.urlValid) {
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
    global: {
      fetch: diagnosticFetch,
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
