import { useEffect, useState } from 'react';
type T = { id: number; text: string; kind: 'ok' | 'err' | 'info' };
let push: (t: T) => void = () => {};
let n = 0;
export const toast = (text: string, kind: T['kind'] = 'ok') => push({ id: ++n, text, kind });

export function Toaster() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => { setItems((x) => [...x, t]); setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 3200); };
  }, []);
  return (
    <div className="fixed left-0 right-0 top-0 z-[70] flex flex-col items-center gap-2 pt-safe px-4 pointer-events-none no-print" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="anim-in rounded-2xl px-4 py-3 text-sm font-medium shadow-xl max-w-md w-full bg-card border border-line"
          style={{ borderColor: t.kind === 'err' ? 'var(--bad)' : t.kind === 'ok' ? 'var(--accent)' : 'var(--line)' }}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
