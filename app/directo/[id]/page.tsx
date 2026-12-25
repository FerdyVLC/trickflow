'use client';
import Link from 'next/link';
import { Now } from '@/components/now';
import { PublicScreen } from '@/components/public';

export default function Page() {
  return <PublicScreen active="directo">{v => <>
    <Now v={v} pub />
    <p className="sub foot">Esta página se actualiza sola. ¿Eres juez o de la organización? <Link href={`/login?next=/e/${v.b.event.id}`}>Entrar</Link></p>
  </>}</PublicScreen>;
}
