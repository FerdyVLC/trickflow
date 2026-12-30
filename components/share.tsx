'use client';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { encode } from 'uqr';
import { updateEvent } from '@/lib/actions';
import type { EventView } from '@/lib/derive';
import { useSession } from '@/lib/hooks';
import { paths } from '@/lib/paths';
import { Icon } from './icons';
import { run, toast } from './ui';

/** Código QR. Siempre negro sobre blanco para que lo lea cualquier cámara. */
export function Qr({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => {
    const q = encode(text, { border: 2 });
    return { size: q.size, d: q.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

/** Enlace del público con la dirección completa. Vacío hasta que carga el navegador. */
export function usePublicUrl(id: string) {
  const [url, setUrl] = useState('');
  useEffect(() => setUrl(window.location.origin + paths(id, true).home), [id]);
  return url;
}

async function copy(text: string, msg: string) {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('No se pudo copiar el enlace', true); }
}

export function ShareSheet({ v, onClose }: { v: EventView; onClose: () => void }) {
  const { user } = useSession();
  const { id, name, published } = v.b.event;
  const url = usePublicUrl(id), role = v.roleOf(user?.id);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onClose]);
  async function share() {
    try { await navigator.share({ title: name, text: `Sigue ${name} en directo`, url }); }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('No se pudo compartir el enlace', true); }
  }
  return createPortal(
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Compartir el directo">
        <div className="hd"><div><h3>Compartir el directo</h3><div className="sub">Quien abra el enlace ve la competición sin registrarse y sin poder tocar nada.</div></div>
          <button className="x" aria-label="Cerrar" autoFocus onClick={onClose}><Icon n="close" /></button></div>
        {!published ? <>
          <div className="note">Este evento no es público: el enlace todavía no funciona. Al hacerlo público, cualquiera verá los nombres de los riders, las notas y los resultados.</div>
          {role === 'director' && <button className="btn y full" onClick={() => run(() => updateEvent(id, { published: true }), 'El evento ya es público')}>Hacer público el evento</button>}
        </> : url && <>
          <div className="qrbox"><Qr text={url} label="Código QR del directo" /></div>
          <div className="url">{url.replace(/^https?:\/\//, '')}</div>
          <div className="row">
            <button className="btn ghost" style={{ flex: 1 }} onClick={() => copy(url, 'Enlace copiado')}>Copiar enlace</button>
            {'share' in navigator && <button className="btn y" style={{ flex: 1 }} onClick={share}><Icon n="share" />Compartir</button>}
          </div>
        </>}
        {role === 'director' && <button className="lnk" onClick={() => copy(`${window.location.origin}/e/${id}/juez`, 'Enlace de los jueces copiado')}>Copiar el enlace para los jueces</button>}
      </div>
    </div>, document.body);
}

export function ShareButton({ v }: { v: EventView }) {
  const [open, setOpen] = useState(false);
  return <><button className="ib" aria-label="Compartir evento" onClick={() => setOpen(true)}><Icon n="share" /></button>{open && <ShareSheet v={v} onClose={() => setOpen(false)} />}</>;
}
