import { createHash } from 'node:crypto';
import { loadSnapshot } from '@/lib/snapshot';

// Una sola lectura de la base de datos sirve a todo el público: la CDN guarda la respuesta 2 segundos.
const FRESH = 'public, max-age=0, s-maxage=2, stale-if-error=60';
const loading = new Map<string, Promise<string | null>>();

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Las peticiones que llegan a la vez comparten la misma lectura
  let p = loading.get(id);
  if (!p) {
    p = loadSnapshot(id).then(b => (b ? JSON.stringify(b) : null)).finally(() => loading.delete(id));
    loading.set(id, p);
  }
  try {
    const body = await p;
    if (!body) return Response.json({ error: 'not_public' }, { status: 404, headers: { 'Cache-Control': FRESH } });
    return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': FRESH, ETag: `W/"${createHash('sha1').update(body).digest('base64url')}"` } });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
