// Valores públicos del proyecto Supabase "trickflow" (la clave publicable está pensada para el navegador).
// Las variables de entorno, si existen, tienen prioridad.
const DEFAULT_URL = 'https://rflqlpqmgivzncuememg.supabase.co';
const DEFAULT_KEY = 'sb_publishable_QWJOrl9c6giotspfCs3wTg_KSD3o6UT';

// Solo se acepta la URL base del proyecto (https://<ref>.supabase.co), sin rutas añadidas.
const envUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
export const SUPABASE_URL = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(envUrl) ? envUrl : DEFAULT_URL;
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_KEY;
/** Dirección de la app en los enlaces de los emails. */
export const SITE_URL = (process.env.SITE_URL || 'https://trickflow.vercel.app').replace(/\/+$/, '');
