'use client';
import { useSession } from '@/lib/hooks';
import { Loading } from '@/components/ui';
import { Landing } from '@/components/landing';
import { Panel } from '@/components/panel';

/** Con cuenta, el panel de administración; sin ella, la portada pública. */
export default function Home() {
  const { user, ready } = useSession();
  if (!ready) return <Loading home />;
  return user ? <Panel key={user.id} userId={user.id} /> : <Landing />;
}
