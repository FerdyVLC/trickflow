import type { Metadata } from 'next';
import { LiveProvider } from '@/lib/live';
import { eventCard } from '@/lib/snapshot';

type Props = { params: Promise<{ id: string }> };

/** Vista previa al pegar el enlace en un chat. Hay nombres de menores: se ve con el enlace, pero no en los buscadores. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ev = await eventCard((await params).id).catch(() => null);
  const title = ev ? `${ev.name} · En directo` : 'TrickFlow · En directo';
  const date = ev?.starts_on && new Date(`${ev.starts_on}T12:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const description = [ev?.discipline, date, ev?.place, 'Notas y clasificación en directo'].filter(Boolean).join(' · ');
  return { title, description, robots: { index: false }, openGraph: { title, description, siteName: 'TrickFlow', locale: 'es_ES', type: 'website', images: ['/icon-512.png'] } };
}

export default async function Layout({ params, children }: Props & { children: React.ReactNode }) {
  return <LiveProvider id={(await params).id}>{children}</LiveProvider>;
}
