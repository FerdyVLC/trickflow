'use client';
import { useSession } from '@/lib/hooks';
import { Loading } from '@/components/ui';
import { EventList } from '@/components/event-list';
import { Panel } from '@/components/panel';

/** Con cuenta, el panel de administración; sin ella, los eventos públicos. */
export default function Home() {
  const { user, ready } = useSession();
  if (!ready) return <Loading home />;
  return user ? <Panel key={user.id} userId={user.id} /> : <EventList />;
}
