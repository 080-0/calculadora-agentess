import { useState } from 'react';
import { Plus, Footprints, Trophy, Pencil } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, SectionTitle, Stat, Empty, Sheet, Field, Input, NumInput, Bar, Toggle, IconButton, Segmented } from '../../components/ui';
import { ChartCard, BarsChart, TrendChart } from '../../components/charts';
import { save, remove } from '../../db/db';
import type { Activity, Shoe } from '../../db/types';
import { paceOf, raceRecords, SPORT_META } from '../../lib/sports';
import { today, weekStart, addDays, fmtNum, fmtPace, fmtDuration, fmtDate, MONTHS } from '../../lib/date';
import { toast } from '../../components/toast';

export function ActivityRow({ a, onClick }: { a: Activity; onClick: () => void }) {
  const M = SPORT_META[a.sport];
  const pace = paceOf(a);
  return (
    <Card className="!p-3" onClick={onClick}>
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl grid place-items-center shrink-0" style={{ background: `color-mix(in srgb, ${M.color} 18%, transparent)`, color: M.color }}><M.icon size={18} /></div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm truncate">{a.title || a.subtype}</div>
          <div className="text-xs text-mute tabular truncate">
            {[a.distanceKm != null && `${fmtNum(a.distanceKm, 2)} km`, a.durationSec != null && fmtDuration(a.durationSec), a.sport === 'run' && pace && `${fmtPace(pace)}/km`, a.avgHr && `${a.avgHr} bpm`].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
        <div className="text-xs text-mute">{fmtDate(a.date)}</div>
      </div>
    </Card>
  );
}

export function shoeKm(s: Shoe, acts: Activity[]) {
  return s.initialKm + acts.filter((a) => a.sport === 'run' && a.shoeId === s.id).reduce((t, a) => t + (a.distanceKm ?? 0), 0);
}

export default function Run() {
  const app = useApp();
  const d = app.data;
  const runs = d.activities.filter((a) => a.sport === 'run').sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? ''));
  const [shoe, setShoe] = useState<Partial<Shoe> | null>(null);
  const [range, setRange] = useState<'w' | 'm'>('w');
  const t = today();
  const ws = weekStart(t);
  const month = t.slice(0, 7);
  const weekRuns = runs.filter((r) => r.date >= ws);
  const monthRuns = runs.filter((r) => r.date.startsWith(month));
  const km = (xs: Activity[]) => xs.reduce((s, r) => s + (r.distanceKm ?? 0), 0);
  const sec = (xs: Activity[]) => xs.reduce((s, r) => s + (r.durationSec ?? 0), 0);
  const withPace = runs.filter((r) => r.distanceKm && r.durationSec);
  const avgPace = withPace.length ? sec(withPace) / km(withPace) : null;
  const longest = runs.reduce<Activity | null>((m, r) => ((r.distanceKm ?? 0) > (m?.distanceKm ?? 0) ? r : m), null);
  const records = raceRecords(runs);

  const weekly = Array.from({ length: 12 }, (_, i) => { const s = addDays(ws, -7 * (11 - i)); const e = addDays(s, 6); return { x: s, y: km(runs.filter((r) => r.date >= s && r.date <= e)), label: `Semana de ${fmtDate(s)}` }; });
  const monthly = Array.from({ length: 12 }, (_, i) => { const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - (11 - i)); const p = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; return { x: MONTHS[dt.getMonth()].slice(0, 3), y: km(runs.filter((r) => r.date.startsWith(p))), label: `${MONTHS[dt.getMonth()]} ${dt.getFullYear()}` }; });
  // evolução do pace em distâncias comparáveis: agrupa por faixa da corrida mais frequente
  const bands = [[0, 4], [4, 7], [7, 12], [12, 18], [18, 30], [30, 100]] as const;
  const bandLabel = (b: readonly [number, number]) => `${b[0]}–${b[1]} km`;
  const [band, setBand] = useState(() => { const counts = bands.map((b) => withPace.filter((r) => r.distanceKm! >= b[0] && r.distanceKm! < b[1]).length); return counts.indexOf(Math.max(...counts)); });
  const bandRuns = withPace.filter((r) => r.distanceKm! >= bands[band][0] && r.distanceKm! < bands[band][1]).reverse();

  return (
    <div className="space-y-3">
      <Button variant="primary" size="lg" icon={<Plus size={18} />} onClick={() => app.openActivity('run')}>Registrar corrida</Button>
      <div className="grid grid-cols-2 gap-3">
        <Card><Stat label="Semana" value={fmtNum(km(weekRuns), 1)} unit="km" sub={`${weekRuns.length} corrida(s)`} accent /></Card>
        <Card><Stat label="Mês" value={fmtNum(km(monthRuns), 1)} unit="km" sub={`${monthRuns.length} corrida(s)`} /></Card>
        <Card><Stat label="Pace médio" value={fmtPace(avgPace)} unit="/km" sub="todas as corridas" /></Card>
        <Card><Stat label="Maior distância" value={fmtNum(longest?.distanceKm, 1)} unit="km" sub={longest ? fmtDate(longest.date) : undefined} /></Card>
        <Card className="col-span-2"><Stat label="Tempo total de corrida" value={fmtDuration(sec(runs), false)} sub={`${fmtNum(km(runs), 1)} km acumulados`} /></Card>
      </div>

      <ChartCard title={range === 'w' ? 'Quilometragem semanal' : 'Quilometragem mensal'} sub="km" right={<Segmented value={range} onChange={setRange} options={[{ value: 'w', label: 'Semanas' }, { value: 'm', label: 'Meses' }]} />}>
        <BarsChart data={range === 'w' ? weekly : monthly} unit="km" color={SPORT_META.run.color} highlightLast fmt={(v) => fmtNum(v, 1)} />
      </ChartCard>
      <ChartCard title="Evolução do pace" sub={`Corridas comparáveis (${bandLabel(bands[band])}) · menor = mais rápido`}>
        <select className="field !py-2 mb-2 text-sm" value={band} onChange={(e) => setBand(+e.target.value)}>{bands.map((b, i) => <option key={i} value={i}>{bandLabel(b)}</option>)}</select>
        <TrendChart data={bandRuns.map((r) => ({ x: r.date, y: paceOf(r) }))} unit="/km" fmt={fmtPace} reversed color={SPORT_META.run.color} />
      </ChartCard>
      <ChartCard title="Frequência cardíaca média por corrida" sub="bpm">
        <TrendChart data={[...runs].reverse().filter((r) => r.avgHr).map((r) => ({ x: r.date, y: r.avgHr }))} unit="bpm" color="var(--bad)" />
      </ChartCard>

      <SectionTitle>Recordes</SectionTitle>
      <Card className="grid grid-cols-3 gap-2 text-center">
        {records.map((r) => (
          <div key={r.key}><Trophy size={16} className="mx-auto mb-1 text-warn" /><div className="text-[11px] text-mute">{r.label}</div>
            <div className="font-bold tabular">{r.best ? fmtDuration(r.best.durationSec) : '—'}</div>
            <div className="text-[10px] text-mute">{r.best ? fmtDate(r.best.date, { day: '2-digit', month: 'short', year: '2-digit' }) : 'sem registro'}</div></div>
        ))}
      </Card>
      <p className="text-[11px] text-mute px-1">Recordes consideram somente corridas registradas com distância compatível (±3%).</p>

      <SectionTitle action={<Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setShoe({ brand: '', model: '', purchaseDate: today(), initialKm: 0, usage: 'Rodagem', limitKm: 700, retired: false })}>Tênis</Button>}>Tênis</SectionTitle>
      {d.shoes.length === 0 ? <Card><Empty icon={<Footprints size={20} />} title="Nenhum tênis cadastrado" text="Cadastre seus tênis para acompanhar a quilometragem." /></Card> : d.shoes.map((s) => {
        const k = shoeKm(s, d.activities);
        const pct = k / s.limitKm;
        return (
          <Card key={s.id} className="!p-3">
            <div className="flex items-center gap-2"><div className="flex-1"><div className="font-semibold text-sm">{s.brand} {s.model}{s.retired && <span className="text-mute"> (aposentado)</span>}</div><div className="text-xs text-mute">{s.usage} · desde {fmtDate(s.purchaseDate, { month: 'short', year: 'numeric' })}</div></div>
              <div className="text-sm font-bold tabular">{fmtNum(k, 0)}/{s.limitKm} km</div><IconButton label="Editar tênis" onClick={() => setShoe(s)}><Pencil size={14} /></IconButton></div>
            <div className="mt-2"><Bar value={k} max={s.limitKm} color={pct >= 1 ? 'var(--bad)' : pct >= 0.85 ? 'var(--warn)' : 'var(--ok)'} /></div>
            {pct >= 0.85 && <div className="text-xs text-warn mt-1">{pct >= 1 ? 'Limite atingido — considere substituir.' : 'Próximo do limite de quilometragem.'}</div>}
          </Card>
        );
      })}

      <SectionTitle>Corridas</SectionTitle>
      {runs.length === 0 ? <Empty icon={<Footprints size={20} />} title="Nenhuma corrida registrada" text="Registre manualmente ou importe um print/arquivo do relógio." /> :
        <div className="space-y-2">{runs.slice(0, 50).map((r) => <ActivityRow key={r.id} a={r} onClick={() => app.openActivity('run', { id: r.id })} />)}</div>}

      {shoe && <ShoeEditor shoe={shoe} onClose={() => setShoe(null)} />}
    </div>
  );
}

function ShoeEditor({ shoe, onClose }: { shoe: Partial<Shoe>; onClose: () => void }) {
  const [s, setS] = useState(shoe);
  const set = (p: Partial<Shoe>) => setS((x) => ({ ...x, ...p }));
  return (
    <Sheet open onClose={onClose} title={s.id ? 'Editar tênis' : 'Novo tênis'} footer={<Button variant="primary" size="lg" onClick={async () => {
      if (!s.brand?.trim() || !s.model?.trim()) return toast('Informe marca e modelo', 'err');
      await save<Shoe>('shoes', s as Shoe); toast('Tênis salvo'); onClose();
    }}>Salvar</Button>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2"><Field label="Marca"><Input value={s.brand ?? ''} onChange={(e) => set({ brand: e.target.value })} /></Field><Field label="Modelo"><Input value={s.model ?? ''} onChange={(e) => set({ model: e.target.value })} /></Field></div>
        <Field label="Data de aquisição"><Input type="date" value={s.purchaseDate ?? ''} onChange={(e) => set({ purchaseDate: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Km inicial"><NumInput value={s.initialKm} min={0} max={10000} onChange={(v) => set({ initialKm: v ?? 0 })} /></Field>
          <Field label="Limite (km)"><NumInput value={s.limitKm} decimals={false} min={50} max={5000} onChange={(v) => set({ limitKm: v ?? 700 })} /></Field>
        </div>
        <Field label="Tipo de utilização"><Input value={s.usage ?? ''} onChange={(e) => set({ usage: e.target.value })} placeholder="Rodagem, provas, treinos rápidos…" /></Field>
        <div className="flex items-center gap-2"><Toggle checked={!!s.retired} onChange={(v) => set({ retired: v })} label="Aposentado" /><span className="text-sm">Aposentado</span></div>
        {s.id && <Button variant="danger" className="w-full" onClick={async () => { if (confirm('Excluir este tênis? As corridas são mantidas.')) { await remove('shoes', s.id!); onClose(); } }}>Excluir tênis</Button>}
      </div>
    </Sheet>
  );
}
