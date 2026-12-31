'use client';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

let client: SupabaseClient | null = null;
// El mismo nombre que pone Supabase por defecto: cambiarlo cerraría las sesiones abiertas
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/** La sesión tal como está guardada, aunque haya caducado. Sin conexión no se puede renovar, pero sigue diciendo quién es. */
export function storedSession(): Session | null {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null; return s?.user?.id ? s : null; } catch { return null; }
}
/**
 * Si la sesión no se ha podido renovar, Supabase pregunta como si fuera el público y las respuestas llegan incompletas.
 * Se trata como un fallo de conexión para no confundirlas con las buenas.
 */
const guarded: typeof fetch = (input, init) => {
  const auth = new Headers(init?.headers).get('authorization'), url = input instanceof Request ? input.url : String(input);
  if (url.includes('/rest/v1/') && (!auth || auth === `Bearer ${SUPABASE_KEY}`) && storedSession()) return Promise.reject(new TypeError('Failed to fetch'));
  return fetch(input, init);
};

/** Cliente de Supabase del navegador (sesión guardada en el dispositivo). */
export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: SESSION_KEY }, global: { fetch: guarded } });
  return client;
}
