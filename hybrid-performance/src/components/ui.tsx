import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react';
import { X, ChevronLeft } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-2xl bg-card p-4 anim-in', onClick && 'active:scale-[0.99] transition cursor-pointer', className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mt-6 mb-2 px-1">
      <h2 className="text-[15px] font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode };
export function Button({ variant = 'secondary', size = 'md', icon, className, children, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.97] disabled:opacity-40 select-none',
        size === 'sm' && 'h-9 px-3 text-sm', size === 'md' && 'h-11 px-4 text-[15px]', size === 'lg' && 'h-14 px-5 text-[17px] w-full',
        variant === 'primary' && 'bg-accent text-accentfg', variant === 'secondary' && 'bg-card2 text-fg',
        variant === 'ghost' && 'bg-transparent text-accent', variant === 'danger' && 'bg-bad/15 text-bad',
        className,
      )}
    >
      {icon}{children}
    </button>
  );
}
export function IconButton({ children, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label} {...p} className={cx('h-10 w-10 grid place-items-center rounded-full bg-card2 active:scale-95 transition', className)}>
      {children}
    </button>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-xs font-medium text-mute mb-1 px-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-mute mt-1 px-1">{hint}</span>}
    </label>
  );
}
export function Input(p: InputHTMLAttributes<HTMLInputElement>) { return <input {...p} className={cx('field', p.className)} />; }

/** Campo numérico que aceita vírgula, valida faixa e devolve number | null. */
export function NumInput({ value, onChange, min, max, step, placeholder, className, decimals = true, autoFocus }: {
  value: number | null | undefined; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; placeholder?: string; className?: string; decimals?: boolean; autoFocus?: boolean;
}) {
  const [txt, setTxt] = useState(value == null ? '' : String(value).replace('.', ','));
  useEffect(() => {
    const cur = txt.trim() === '' ? null : parseFloat(txt.replace(',', '.'));
    if (cur !== (value ?? null)) setTxt(value == null ? '' : String(value).replace('.', ','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const invalid = (() => {
    if (!txt.trim()) return false;
    const n = parseFloat(txt.replace(',', '.'));
    return isNaN(n) || (min != null && n < min) || (max != null && n > max);
  })();
  return (
    <input
      inputMode={decimals ? 'decimal' : 'numeric'} value={txt} placeholder={placeholder} step={step} autoFocus={autoFocus}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,-]/g, '');
        setTxt(t);
        if (!t.trim()) return onChange(null);
        const n = parseFloat(t.replace(',', '.'));
        if (!isNaN(n) && (min == null || n >= min) && (max == null || n <= max)) onChange(n);
      }}
      onFocus={(e) => e.target.select()}
      className={cx('field tabular', invalid && '!border-bad', className)}
      aria-invalid={invalid}
    />
  );
}

export function Select<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] | readonly T[]; className?: string }) {
  const opts = (options as readonly (T | { value: T; label: string })[]).map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className={cx('field appearance-none', className)}>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cx('flex gap-1 rounded-xl bg-card2 p-1 overflow-x-auto no-scrollbar', className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cx('flex-1 min-w-fit whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition', value === o.value ? 'bg-accent text-accentfg shadow' : 'text-mute')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly T[] }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
      {options.map((o) => (
        <button key={o} onClick={() => onChange(o)} className={cx('whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium border transition', value === o ? 'bg-accent text-accentfg border-accent' : 'border-line text-mute')}>{o}</button>
      ))}
    </div>
  );
}

/** Escala 0–10 ou 1–5 com botões grandes. */
export function Scale({ value, onChange, min = 0, max = 10, labels }: { value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; labels?: [string, string] }) {
  const n = Array.from({ length: max - min + 1 }, (_, i) => i + min);
  return (
    <div>
      <div className="flex gap-1">
        {n.map((v) => (
          <button key={v} onClick={() => onChange(value === v ? null : v)}
            className={cx('flex-1 h-10 rounded-lg text-sm font-semibold tabular transition', value === v ? 'bg-accent text-accentfg' : 'bg-card2 text-mute')}>{v}</button>
        ))}
      </div>
      {labels && <div className="flex justify-between text-[11px] text-mute mt-1 px-1"><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 rounded-full transition shrink-0', checked ? 'bg-accent' : 'bg-card2 border border-line')}>
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Sheet({ open, onClose, title, children, full, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={cx('relative w-full max-w-xl bg-bg rounded-t-3xl anim-sheet flex flex-col', full ? 'h-[100dvh] rounded-none sm:rounded-t-3xl sm:h-[95dvh]' : 'max-h-[92dvh]')}>
        <div className={cx('flex items-center gap-2 px-4 pb-2 border-b border-line/60', full ? 'pt-safe' : 'pt-3')}>
          {full ? <IconButton label="Voltar" onClick={onClose}><ChevronLeft size={20} /></IconButton> : null}
          <div className="flex-1 font-semibold text-[17px] truncate">{title}</div>
          {!full && <IconButton label="Fechar" onClick={onClose}><X size={18} /></IconButton>}
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer && <div className="px-4 pt-2 pb-safe border-t border-line/60 bg-bg">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-8 px-6 gap-2 text-mute">
      {icon && <div className="h-12 w-12 rounded-full bg-card2 grid place-items-center mb-1">{icon}</div>}
      <div className="font-semibold text-fg">{title}</div>
      {text && <p className="text-sm max-w-xs">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, unit, sub, accent }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-mute font-medium truncate">{label}</div>
      <div className={cx('text-2xl font-bold tabular tracking-tight leading-tight', accent && 'text-accent')}>
        {value}{unit && <span className="text-sm font-semibold text-mute ml-1">{unit}</span>}
      </div>
      {sub && <div className="text-xs text-mute truncate">{sub}</div>}
    </div>
  );
}

export function Bar({ value, max, color = 'var(--accent)', height = 6 }: { value: number; max: number; color?: string; height?: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="w-full rounded-full bg-card2 overflow-hidden" style={{ height }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Ring({ value, max, size = 64, stroke = 7, color = 'var(--accent)', children }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--card2)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Badge({ children, color }: { children: ReactNode; color?: string }) {
  return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: `color-mix(in srgb, ${color ?? 'var(--accent)'} 18%, transparent)`, color: color ?? 'var(--accent)' }}>{children}</span>;
}

export function ListRow({ title, sub, right, onClick, icon }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; icon?: ReactNode }) {
  return (
    <div onClick={onClick} className={cx('flex items-center gap-3 py-3', onClick && 'cursor-pointer active:opacity-70')}>
      {icon}
      <div className="flex-1 min-w-0">
        <div className="font-medium truncate">{title}</div>
        {sub && <div className="text-xs text-mute truncate">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

/** Confirmação nativa (simples e confiável no iOS). */
export const confirmAction = (msg: string) => window.confirm(msg);
