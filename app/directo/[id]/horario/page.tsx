'use client';
import { CronoBlock, Days } from '@/components/crono';
import { Icon } from '@/components/icons';
import { PublicScreen } from '@/components/public';

export default function Page() {
  return <PublicScreen active="horario" title={() => 'Horario'}>{v => {
    const blocks = v.agenda();
    return blocks.length ? <>
      <p className="sub">Horas previstas. Se ajustan solas si la competición se adelanta o se retrasa.</p>
      <Days v={v} blocks={blocks} render={b => <CronoBlock key={b.key} v={v} b={b} pub />} />
    </> : <div className="empty card"><Icon n="clock" />Aún no hay horario.</div>;
  }}</PublicScreen>;
}
