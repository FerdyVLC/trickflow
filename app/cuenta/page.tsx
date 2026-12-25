'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { Header, MainTabs, initials, run } from '@/components/ui';
import { Icon } from '@/components/icons';

export default function Account() {
  const { user, ready } = useSession();
  const [installed, setInstalled] = useState(true);
  useEffect(() => { setInstalled(window.matchMedia('(display-mode: standalone)').matches); }, []);
  const signOut = () => run(async () => { const { error } = await supabase().auth.signOut(); if (error) throw error; }, 'Has salido de tu cuenta');
  return (
    <>
      <Header title="Cuenta" />
      <main className="wrap">
        {!ready ? <div className="sk" style={{ height: 72 }} /> : user ? (
          <div className="group">
            <div className="item"><span className="av">{initials(user.email ?? '')}</span><span className="tx"><b>{user.email}</b><span className="sub">Sesión abierta en este dispositivo</span></span></div>
            <Link className="item" href="/riders"><Icon n="list" /><span className="tx"><b>Mis riders</b><span className="sub">Fichas de los riders de tus eventos</span></span><Icon n="next" /></Link>
            <button className="item" onClick={signOut}><Icon n="logout" /><span className="tx"><b>Salir</b></span></button>
          </div>
        ) : (
          <div className="empty card"><Icon n="user" /><h3>No has entrado</h3>Entra para crear eventos o puntuar como juez.<br /><Link className="btn y" href="/login?next=/cuenta">Entrar</Link></div>
        )}
        {!installed && <>
          <div className="sec"><h2>Llévala en el móvil</h2></div>
          <div className="group">
            <div className="item"><Icon n="phone" /><span className="tx"><b>iPhone</b><span className="sub">En Safari, pulsa Compartir y elige «Añadir a pantalla de inicio».</span></span></div>
            <div className="item"><Icon n="phone" /><span className="tx"><b>Android</b><span className="sub">En Chrome, abre el menú y elige «Añadir a pantalla de inicio» o «Instalar aplicación».</span></span></div>
          </div>
        </>}
      </main>
      <MainTabs active="cuenta" />
    </>
  );
}
