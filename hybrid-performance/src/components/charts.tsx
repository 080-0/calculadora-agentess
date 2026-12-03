import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, Cell } from 'recharts';
import type { ReactNode } from 'react';
import { fmtDate, fmtNum } from '../lib/date';
import { Empty } from './ui';
import { LineChart as LineIcon } from 'lucide-react';

export interface Pt { x: string; y: number | null; label?: string }

function Tip({ active, payload, unit, fmt }: { active?: boolean; payload?: { payload: Pt }[]; unit?: string; fmt?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl bg-card border border-line px-3 py-2 text-xs shadow-xl">
      <div className="text-mute">{p.label ?? (/^\d{4}-\d{2}-\d{2}$/.test(p.x) ? fmtDate(p.x, { day: '2-digit', month: 'short', year: '2-digit' }) : p.x)}</div>
      <div className="font-bold text-sm tabular">{p.y == null ? '—' : fmt ? fmt(p.y) : fmtNum(p.y, 1)} {unit}</div>
    </div>
  );
}
const xFmt = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : v);

/** Gráfico de linha de uma única série (título nomeia a série; sem legenda). */
export function TrendChart({ data, unit, color = 'var(--accent)', height = 180, fmt, reversed, emptyText }: { data: Pt[]; unit?: string; color?: string; height?: number; fmt?: (v: number) => string; reversed?: boolean; emptyText?: string }) {
  const valid = data.filter((d) => d.y != null);
  if (valid.length < 2) return <Empty icon={<LineIcon size={20} />} title="Dados insuficientes" text={emptyText ?? 'Registre pelo menos dois valores para ver a evolução.'} />;
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={valid} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="0" />
          <XAxis dataKey="x" tickFormatter={xFmt} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis width={40} tickLine={false} axisLine={false} domain={['auto', 'auto']} reversed={reversed} tickFormatter={(v) => (fmt ? fmt(v) : fmtNum(v, 1))} />
          <Tooltip content={<Tip unit={unit} fmt={fmt} />} cursor={{ stroke: 'var(--mute)', strokeWidth: 1 }} />
          <Line type="monotone" dataKey="y" stroke={color} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: color }} activeDot={{ r: 5, stroke: 'var(--bg)', strokeWidth: 2 }} isAnimationActive />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarsChart({ data, unit, color = 'var(--accent)', height = 170, highlightLast, fmt, emptyText }: { data: Pt[]; unit?: string; color?: string; height?: number; highlightLast?: boolean; fmt?: (v: number) => string; emptyText?: string }) {
  if (!data.some((d) => (d.y ?? 0) > 0)) return <Empty icon={<LineIcon size={20} />} title="Sem registros no período" text={emptyText} />;
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="x" tickFormatter={xFmt} tickLine={false} axisLine={false} minTickGap={8} />
          <YAxis width={40} tickLine={false} axisLine={false} tickFormatter={(v) => (fmt ? fmt(v) : fmtNum(v))} />
          <Tooltip content={<Tip unit={unit} fmt={fmt} />} cursor={{ fill: 'var(--card2)' }} />
          <Bar dataKey="y" radius={[4, 4, 0, 0]} maxBarSize={28}>
            {data.map((_, i) => <Cell key={i} fill={color} fillOpacity={highlightLast && i !== data.length - 1 ? 0.45 : 1} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartCard({ title, sub, children, right }: { title: string; sub?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-card p-4 anim-in">
      <div className="flex items-start justify-between mb-2">
        <div><div className="font-semibold">{title}</div>{sub && <div className="text-xs text-mute">{sub}</div>}</div>
        {right}
      </div>
      {children}
    </div>
  );
}
