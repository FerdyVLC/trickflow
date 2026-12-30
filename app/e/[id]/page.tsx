'use client';
import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { paths } from '@/lib/paths';
import { EventHeader, EventTabs, Loading } from '@/components/ui';
import { Now } from '@/components/now';

/** Quien no ha entrado con su cuenta es público: va a la versión para mirar, que no gasta conexiones de tiempo real. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const router = useRouter();
  const guest = ready && !user;
  useEffect(() => { if (guest) router.replace(paths(id, true).home); }, [guest, id, router]);
  return user ? <Live id={id} /> : <Loading />;
}

function Live({ id }: { id: string }) {
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  return (
    <>
      <EventHeader v={v} error={error} />
      <main className="wrap"><Now v={v} /></main>
      <EventTabs v={v} active="" />
    </>
  );
}
