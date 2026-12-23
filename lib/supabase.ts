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
  // Solo se acepta la URL base del proyecto (https://<ref>.supabase.co), sin rutas añadidas.
  const envUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const url = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(envUrl) ? envUrl : DEFAULT_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_KEY;
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}
