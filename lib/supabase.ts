'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

// Valores públicos del proyecto Supabase "trickflow" (la clave publicable está pensada para el navegador).
// Las variables de entorno, si existen, tienen prioridad.
const DEFAULT_URL = 'https://rflqlpqmgivzncuememg.supabase.co';
const DEFAULT_KEY = 'sb_publishable_QWJOrl9c6giotspfCs3wTg_KSD3o6UT';

/** Cliente de Supabase del navegador (sesión guardada en el dispositivo). */
export function supabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_KEY;
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}
