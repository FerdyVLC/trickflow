'use client';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { Header } from '@/components/ui';

/** Lo que sale al abrir sin conexión una pantalla que no está guardada en el móvil (public/sw.js). */
export default function Page() {
  return <>
    <Header bar="TrickFlow" back="/" />
    <main className="wrap"><div className="empty card"><Icon n="alert" /><h3>Esta pantalla necesita conexión</h3>Sin conexión puedes abrir el panel y los eventos que ya hayas visto en este móvil.<br />
      <span className="row" style={{ justifyContent: 'center' }}><Link className="btn y" href="/">Ir al inicio</Link><button className="btn ghost" onClick={() => window.location.reload()}>Volver a intentarlo</button></span></div></main>
  </>;
}
