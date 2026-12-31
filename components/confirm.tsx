'use client';
export function Confirm({ title, text, ok, onYes, onNo }: { title: string; text: string; ok: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="ov" style={{ alignItems: 'center' }}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={title}><h3>{title}</h3><p>{text}</p>
        <div className="row"><button className="btn ghost" style={{ flex: 1 }} onClick={onNo}>Cancelar</button><button className="btn r" style={{ flex: 1 }} onClick={onYes}>{ok}</button></div>
      </div>
    </div>
  );
}
