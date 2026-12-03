import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Camera, Trash2, Printer, ChevronLeft, ChevronRight, Award, FileDown } from 'lucide-react';
import { useApp } from '../app-context';
import { Card, Button, Segmented, Chips, SectionTitle, Empty, Stat, Sheet, Field, Input, NumInput, Select, IconButton, Bar, cx, Badge } from '../components/ui';
import { ChartCard, TrendChart, BarsChart } from '../components/charts';
import { save, remove, db } from '../db/db';
import type { BodyLog, Photo, SportKind } from '../db/types';
import { today, addDays, weekStart, range as dateRange, fmtNum, fmtDate, fmtDuration, fmtPace, MONTHS, parseISO } from '../lib/date';
import { exerciseHistory, exerciseRecords, workoutStats, exerciseStats } from '../lib/strength';
import { SPORT_META, paceOf, raceRecords } from '../lib/sports';
import { sumLogs } from '../lib/nutrition';
import { plannedForDate, doneForDate, matchPlan } from '../lib/plan';
import { weeklyReport } from '../lib/report';
import { computeAchievements } from '../lib/achievements';
import { readImage } from '../lib/image';
import { downloadFile, workoutsCSV, activitiesCSV, bodyCSV } from '../lib/backup';
import { toast } from '../components/toast';

type RangeKey = '7' | '30' | '90' | '180' | '365' | 'all' | 'custom';
const RANGES: { value: RangeKey; label: string }[] = [
  { value: '7', label: '7 dias' }, { value: '30', label: '30 dias' }, { value: '90', label: '90 dias' }, { value: '180', label: '6 meses' }, { value: '365', label: '1 ano' }, { value: 'all', label: 'Tudo' }, { value: 'custom', label: 'Personalizado' },
];
type Sec = 'body' | 'strength' | 'run' | 'nutrition' | 'general' | 'report';

export default function Evolution() {
  const { sub, setTab, data: d } = useApp();
  const sec: Sec = (['body', 'strength', 'run', 'nutrition', 'general', 'report'].includes(sub ?? '') ? sub : 'body') as Sec;
  const [rk, setRk] = useState<RangeKey>('90');
  const [from, setFrom] = useState(addDays(today(), -30));
  const [to, setTo] = useState(today());
  const allDates = [...d.workouts.map((w) => w.date), ...d.activities.map((a) => a.date), ...d.body.map((b) => b.date), ...d.mealLogs.map((m) => m.date)].sort();
  const start = rk === 'custom' ? from : rk === 'all' ? (allDates[0] ?? today()) : addDays(today(), -Number(rk) + 1);
  const end = rk === 'custom' ? to : today();
  const R = { start, end };

  return (
    <div className="space-y-3">
      <div className="sticky top-[calc(max(env(safe-area-inset-top),12px)+48px)] z-20 bg-bg pb-2 -mx-4 px-4 space-y-2">
        <Segmented value={sec} onChange={(v) => setTab('evolution', v)} options={[
          { value: 'body', label: 'Corpo' }, { value: 'strength', label: 'Musculação' }, { value: 'run', label: 'Corrida' }, { value: 'nutrition', label: 'Nutrição' }, { value: 'general', label: 'Geral' }, { value: 'report', label: 'Relatório' },
        ]} />
        {sec !== 'report' && <Chips value={RANGES.find((r) => r.value === rk)!.label} onChange={(l) => setRk(RANGES.find((r) => r.label === l)!.value)} options={RANGES.map((r) => r.label)} />}
        {rk === 'custom' && sec !== 'report' && (
          <div className="grid grid-cols-2 gap-2"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><Input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></div>
        )}
      </div>
      {sec === 'body' && <Body R={R} />}
      {sec === 'strength' && <StrengthEvo R={R} />}
      {sec === 'run' && <RunEvo R={R} />}
      {sec === 'nutrition' && <NutritionEvo R={R} />}
      {sec === 'general' && <General R={R} />}
      {sec === 'report' && <Report />}
    </div>
  );
}
type RP = { R: { start: string; end: string } };
const inR = <X extends { date: string }>(xs: X[], R: RP['R']) => xs.filter((x) => x.date >= R.start && x.date <= R.end);

/** Buckets semanais (segunda) dentro do período */
function weeks(R: RP['R']) {
  const out: string[] = [];
  for (let w = weekStart(R.start); w <= R.end; w = addDays(w, 7)) out.push(w);
  return out.slice(-26);
}

// ---------------- CORPO ----------------
const MEASURES: { key: keyof BodyLog; label: string; unit: string }[] = [
  { key: 'weight', label: 'Peso corporal', unit: 'kg' }, { key: 'abdomen', label: 'Circunferência abdominal', unit: 'cm' }, { key: 'waist', label: 'Cintura', unit: 'cm' },
  { key: 'chest', label: 'Peitoral', unit: 'cm' }, { key: 'arm', label: 'Braço', unit: 'cm' }, { key: 'thigh', label: 'Coxa', unit: 'cm' },
  { key: 'bodyFat', label: 'Percentual de gordura', unit: '%' }, { key: 'muscleMass', label: 'Massa muscular', unit: 'kg' },
];

function Body({ R }: RP) {
  const { data: d } = useApp();
  const [form, setForm] = useState<Partial<BodyLog> | null>(null);
  const [period, setPeriod] = useState<'manhã' | 'noite' | 'ambos'>('manhã');
  const [compare, setCompare] = useState(false);
  const logs = inR(d.body, R);
  // fotos de refeições (anexadas no assistente de calorias) não entram na evolução corporal
  const photos = useLiveQuery(async () => (await db.photos.orderBy('date').toArray()).filter((p) => p.pose !== 'Refeição'), []);
  const latest = (k: keyof BodyLog) => [...d.body].reverse().find((b) => b[k] != null)?.[k] as number | undefined;
  const series = (k: keyof BodyLog) => logs.filter((b) => b[k] != null && (k !== 'abdomen' || period === 'ambos' || b.period === period)).map((b) => ({ x: b.date, y: b[k] as number, label: `${fmtDate(b.date)} · ${b.period}` }));
  const abdDiff = d.body.filter((b) => b.abdomen != null);
  const dayPairs = [...new Set(abdDiff.map((b) => b.date))].map((dt) => { const m = abdDiff.find((b) => b.date === dt && b.period === 'manhã'); const n = abdDiff.find((b) => b.date === dt && b.period === 'noite'); return m && n ? { x: dt, y: n.abdomen! - m.abdomen! } : null; }).filter(Boolean) as { x: string; y: number }[];

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setForm({ date: today(), period: new Date().getHours() < 14 ? 'manhã' : 'noite' })}>Registrar medidas</Button>
        <label className="inline-flex items-center justify-center gap-2 rounded-xl bg-card2 h-11 font-semibold cursor-pointer"><Camera size={16} />Foto
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
            const dataUrl = await readImage(f, 1080, 0.8);
            await save<Photo>('photos', { date: today(), pose: 'Frente', dataUrl });
            toast('Foto salva com privacidade no aparelho');
          }} />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Card className="!p-3"><Stat label="Peso" value={fmtNum(latest('weight') ?? d.profile.startWeight, 1)} unit="kg" /></Card>
        <Card className="!p-3"><Stat label="Abdômen" value={fmtNum(latest('abdomen'), 1)} unit="cm" /></Card>
        <Card className="!p-3"><Stat label="Gordura" value={fmtNum(latest('bodyFat'), 1)} unit="%" /></Card>
      </div>
      {d.body.length === 0 ? <Empty title="Nenhuma medida registrada" text="Registre peso e circunferências para acompanhar sua recomposição corporal." /> : (
        <>
          <ChartCard title="Peso corporal" sub="kg"><TrendChart data={series('weight')} unit="kg" /></ChartCard>
          <ChartCard title="Circunferência abdominal" sub="cm" right={<Segmented value={period} onChange={setPeriod} options={[{ value: 'manhã', label: 'Manhã' }, { value: 'noite', label: 'Noite' }, { value: 'ambos', label: 'Ambos' }]} />}>
            <TrendChart data={series('abdomen')} unit="cm" color="var(--c-run)" />
          </ChartCard>
          {dayPairs.length > 0 && (
            <ChartCard title="Variação de distensão (noite − manhã)" sub="cm no mesmo dia"><BarsChart data={dayPairs.slice(-20)} unit="cm" color="var(--warn)" fmt={(v) => fmtNum(v, 1)} /></ChartCard>
          )}
          {MEASURES.slice(2).map((m) => series(m.key).length >= 2 && <ChartCard key={m.key} title={m.label} sub={m.unit}><TrendChart data={series(m.key)} unit={m.unit} /></ChartCard>)}
          <SectionTitle>Registros</SectionTitle>
          {[...logs].reverse().slice(0, 20).map((b) => (
            <Card key={b.id} className="!p-3" onClick={() => setForm(b)}>
              <div className="flex justify-between text-sm"><b>{fmtDate(b.date)} · {b.period}</b><span className="tabular">{b.weight != null ? `${fmtNum(b.weight, 1)} kg` : ''}</span></div>
              <div className="text-xs text-mute tabular">{MEASURES.slice(1).filter((m) => b[m.key] != null).map((m) => `${m.label.split(' ')[0]} ${fmtNum(b[m.key] as number, 1)}${m.unit}`).join(' · ')}</div>
            </Card>
          ))}
        </>
      )}

      <SectionTitle action={photos && photos.length >= 2 ? <Button size="sm" variant="ghost" onClick={() => setCompare(true)}>Comparar</Button> : undefined}>Fotos de evolução</SectionTitle>
      {!photos?.length ? <Card><Empty icon={<Camera size={20} />} title="Nenhuma foto" text="As fotos ficam salvas apenas no aparelho (e na sua nuvem privada, se configurada)." /></Card> : (
        <div className="grid grid-cols-3 gap-2">
          {[...photos].reverse().map((p) => (
            <div key={p.id} className="relative rounded-xl overflow-hidden bg-card aspect-[3/4]">
              <img src={p.dataUrl} alt={`Foto ${p.date}`} className="w-full h-full object-cover" />
              <div className="absolute bottom-0 inset-x-0 bg-black/60 text-[10px] text-white px-1.5 py-1 flex justify-between items-center">
                <span>{fmtDate(p.date, { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                <button aria-label="Excluir foto" onClick={async () => { if (confirm('Excluir esta foto?')) { await remove('photos', p.id); } }}><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form && <BodyForm log={form} onClose={() => setForm(null)} />}
      {compare && photos && <PhotoCompare photos={photos} onClose={() => setCompare(false)} />}
    </>
  );
}

function BodyForm({ log, onClose }: { log: Partial<BodyLog>; onClose: () => void }) {
  const [b, setB] = useState(log);
  return (
    <Sheet open onClose={onClose} title={b.id ? 'Editar medidas' : 'Registrar medidas'} footer={
      <div className="flex gap-2">{b.id && <Button variant="danger" onClick={async () => { await remove('body', b.id!); onClose(); }}>Excluir</Button>}
        <Button variant="primary" size="lg" className="flex-1" onClick={async () => {
          if (!MEASURES.some((m) => b[m.key] != null)) return toast('Informe pelo menos uma medida', 'err');
          await save<BodyLog>('body', b as BodyLog); toast('Medidas salvas'); onClose();
        }}>Salvar</Button></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Data"><Input type="date" value={b.date ?? ''} max={today()} onChange={(e) => setB({ ...b, date: e.target.value })} /></Field>
          <Field label="Período"><Select value={b.period ?? 'manhã'} onChange={(v) => setB({ ...b, period: v })} options={[{ value: 'manhã', label: 'Manhã' }, { value: 'noite', label: 'Noite' }]} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {MEASURES.map((m) => (
            <Field key={m.key} label={`${m.label} (${m.unit})`}>
              <NumInput value={b[m.key] as number | null} min={0} max={m.unit === '%' ? 70 : 400} onChange={(v) => setB({ ...b, [m.key]: v })} />
            </Field>
          ))}
        </div>
        <p className="text-[11px] text-mute">Percentual de gordura e massa muscular: informe apenas valores medidos (bioimpedância, dobras, DEXA).</p>
      </div>
    </Sheet>
  );
}

function PhotoCompare({ photos, onClose }: { photos: Photo[]; onClose: () => void }) {
  const [a, setA] = useState(photos[0].id);
  const [b, setB] = useState(photos[photos.length - 1].id);
  const opt = photos.map((p) => ({ value: p.id, label: fmtDate(p.date, { day: '2-digit', month: 'short', year: 'numeric' }) }));
  const pa = photos.find((p) => p.id === a)!, pb = photos.find((p) => p.id === b)!;
  return (
    <Sheet open onClose={onClose} title="Comparar fotos" full>
      <div className="grid grid-cols-2 gap-2 mb-2"><Select value={a} onChange={setA} options={opt} /><Select value={b} onChange={setB} options={opt} /></div>
      <div className="grid grid-cols-2 gap-2">{[pa, pb].map((p, i) => <img key={i} src={p.dataUrl} alt="" className="w-full rounded-xl object-cover aspect-[3/4]" />)}</div>
    </Sheet>
  );
}

// ---------------- MUSCULAÇÃO ----------------
function StrengthEvo({ R }: RP) {
  const { data: d } = useApp();
  const ws = inR(d.workouts.filter((w) => w.status === 'done'), R).sort((a, b) => a.date.localeCompare(b.date));
  // somente exercícios com registros reais, o mais recente primeiro
  const recentFirst = d.workouts.filter((w) => w.status === 'done').sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const usedIds = [...new Set(recentFirst.flatMap((w) => w.exercises.filter((e) => exerciseStats(e).setsDone > 0 || exerciseStats(e).topLoad != null).map((e) => e.exerciseId)))];
  const exOpts = usedIds.map((id) => ({ value: id, label: d.exercises.find((e) => e.id === id)?.name ?? recentFirst.flatMap((w) => w.exercises).find((e) => e.exerciseId === id)?.name ?? '—' }));
  const [ex, setEx] = useState(exOpts[0]?.value ?? '');
  if (!ws.length && !exOpts.length) return <Empty title="Nenhum treino no período" text="Finalize treinos de musculação para ver sua evolução." />;
  const hist = exerciseHistory(ws, ex).reverse();
  const rec = exerciseRecords(exerciseHistory(d.workouts, ex));
  const wk = weeks(R);
  const volWeek = wk.map((w) => ({ x: w, y: ws.filter((x) => x.date >= w && x.date <= addDays(w, 6)).reduce((s, x) => s + workoutStats(x).volume, 0), label: `Semana de ${fmtDate(w)}` }));
  const freqWeek = wk.map((w) => ({ x: w, y: ws.filter((x) => x.date >= w && x.date <= addDays(w, 6)).length, label: `Semana de ${fmtDate(w)}` }));
  const groups: Record<string, number> = {};
  for (const w of ws) for (const e of w.exercises) groups[e.muscleGroup] = (groups[e.muscleGroup] ?? 0) + exerciseStats(e).setsDone;
  const groupList = Object.entries(groups).sort((a, b) => b[1] - a[1]);
  const nWeeks = Math.max(1, wk.length);
  const byTpl = d.templates.map((t) => { const xs = ws.filter((w) => w.templateId === t.id); return { t, n: xs.length, vol: xs.length ? xs.reduce((s, w) => s + workoutStats(w).volume, 0) / xs.length : 0, dur: xs.length ? xs.reduce((s, w) => s + w.durationSec, 0) / xs.length : 0, last: xs[xs.length - 1]?.date }; });
  const c = SPORT_META.strength.color;
  return (
    <>
      <ChartCard title="Evolução por exercício" sub="Carga máxima (kg) por sessão">
        <Select value={ex} onChange={setEx} options={exOpts} className="!py-2 mb-2 text-sm" />
        <TrendChart data={hist.map((h) => ({ x: h.workout.date, y: h.stats.topLoad }))} unit="kg" color={c} />
        <div className="grid grid-cols-3 gap-2 text-center mt-2 text-xs">
          <div><div className="text-mute">Maior carga</div><b className="tabular">{rec.maxLoad ?? '—'} kg × {rec.maxLoadReps ?? '—'}</b></div>
          <div><div className="text-mute">1RM estimado*</div><b className="tabular">{fmtNum(rec.bestE1rm, 1)} kg</b></div>
          <div><div className="text-mute">Maior volume</div><b className="tabular">{fmtNum(rec.bestVolume)} kg</b></div>
        </div>
      </ChartCard>
      <ChartCard title="1RM estimado" sub="Fórmula de Epley · estimativa, não teste real"><TrendChart data={hist.map((h) => ({ x: h.workout.date, y: h.stats.bestE1rm ? +h.stats.bestE1rm.toFixed(1) : null }))} unit="kg" color={c} /></ChartCard>
      <ChartCard title="Repetições na carga máxima" sub="reps"><TrendChart data={hist.map((h) => ({ x: h.workout.date, y: h.stats.repsAtTop }))} unit="reps" color={c} /></ChartCard>
      <ChartCard title="Volume semanal" sub="kg (carga × repetições)"><BarsChart data={volWeek} unit="kg" color={c} highlightLast /></ChartCard>
      <ChartCard title="Frequência semanal" sub="treinos de musculação"><BarsChart data={freqWeek} unit="treinos" color={c} highlightLast /></ChartCard>
      <ChartCard title="Séries por grupo muscular" sub={`média semanal no período (${nWeeks} sem.)`}>
        {groupList.length === 0 ? <Empty title="Sem séries no período" /> : groupList.map(([g, n]) => (
          <div key={g} className="mb-2"><div className="flex justify-between text-sm"><span>{g}</span><span className="tabular text-mute">{fmtNum(n / nWeeks, 1)} séries/sem</span></div><Bar value={n} max={groupList[0][1]} color={c} /></div>
        ))}
      </ChartCard>
      <ChartCard title="Comparação entre treinos" sub="no período">
        <div className="grid grid-cols-[40px_1fr_1fr_1fr] gap-y-2 text-sm tabular">
          <span className="text-mute text-xs">Treino</span><span className="text-mute text-xs">Sessões</span><span className="text-mute text-xs">Volume médio</span><span className="text-mute text-xs">Duração média</span>
          {byTpl.map(({ t, n, vol, dur }) => [<b key={t.id + 'a'}>{t.code}</b>, <span key={t.id + 'b'}>{n}</span>, <span key={t.id + 'c'}>{n ? `${fmtNum(vol)} kg` : '—'}</span>, <span key={t.id + 'd'}>{n ? fmtDuration(dur, false) : '—'}</span>])}
        </div>
      </ChartCard>
      <p className="text-[11px] text-mute px-1">* 1RM estimado apenas para séries de até 12 repetições. Volume em modo rápido considera somente a série informada.</p>
    </>
  );
}

// ---------------- CORRIDA ----------------
function RunEvo({ R }: RP) {
  const { data: d } = useApp();
  const runs = inR(d.activities.filter((a) => a.sport === 'run'), R).sort((a, b) => a.date.localeCompare(b.date));
  if (!runs.length) return <Empty title="Nenhuma corrida no período" />;
  const wk = weeks(R);
  const km = runs.reduce((s, r) => s + (r.distanceKm ?? 0), 0);
  const sec = runs.reduce((s, r) => s + (r.durationSec ?? 0), 0);
  const months: string[] = [];
  for (let m = R.start.slice(0, 7); m <= R.end.slice(0, 7); ) { months.push(m); const dt = parseISO(m + '-01'); dt.setMonth(dt.getMonth() + 1); m = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; }
  const c = SPORT_META.run.color;
  const rec = raceRecords(d.activities.filter((a) => a.sport === 'run'));
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Card className="!p-3"><Stat label="Distância" value={fmtNum(km, 1)} unit="km" /></Card>
        <Card className="!p-3"><Stat label="Corridas" value={runs.length} /></Card>
        <Card className="!p-3"><Stat label="Pace médio" value={fmtPace(km ? sec / km : null)} /></Card>
      </div>
      <ChartCard title="Volume semanal" sub="km"><BarsChart data={wk.map((w) => ({ x: w, y: runs.filter((r) => r.date >= w && r.date <= addDays(w, 6)).reduce((s, r) => s + (r.distanceKm ?? 0), 0), label: `Semana de ${fmtDate(w)}` }))} unit="km" color={c} highlightLast fmt={(v) => fmtNum(v, 1)} /></ChartCard>
      {months.length > 1 && <ChartCard title="Volume mensal" sub="km"><BarsChart data={months.slice(-12).map((m) => ({ x: MONTHS[+m.slice(5) - 1].slice(0, 3), y: runs.filter((r) => r.date.startsWith(m)).reduce((s, r) => s + (r.distanceKm ?? 0), 0), label: m }))} unit="km" color={c} fmt={(v) => fmtNum(v, 1)} /></ChartCard>}
      <ChartCard title="Pace por corrida" sub="min/km · menor = mais rápido"><TrendChart data={runs.map((r) => ({ x: r.date, y: paceOf(r) }))} fmt={fmtPace} reversed color={c} /></ChartCard>
      <ChartCard title="Distância por corrida" sub="km"><TrendChart data={runs.map((r) => ({ x: r.date, y: r.distanceKm }))} unit="km" color={c} /></ChartCard>
      <ChartCard title="FC média" sub="bpm"><TrendChart data={runs.map((r) => ({ x: r.date, y: r.avgHr }))} unit="bpm" color="var(--bad)" /></ChartCard>
      <ChartCard title="Recordes (todo o histórico)">
        <div className="grid grid-cols-3 text-center">{rec.map((r) => <div key={r.key}><div className="text-xs text-mute">{r.label}</div><b className="tabular">{r.best ? fmtDuration(r.best.durationSec) : '—'}</b></div>)}</div>
      </ChartCard>
    </>
  );
}

// ---------------- NUTRIÇÃO ----------------
function NutritionEvo({ R }: RP) {
  const { data: d } = useApp();
  const logs = inR(d.mealLogs, R);
  if (!logs.length && !inR(d.water, R).length) return <Empty title="Sem registros alimentares no período" />;
  const days = [...new Set(logs.map((l) => l.date))].sort();
  const daily = days.map((day) => ({ day, ...sumLogs(logs.filter((l) => l.date === day)) }));
  const wk = weeks(R);
  const weekAvg = (k: 'kcal' | 'p') => wk.map((w) => { const xs = daily.filter((x) => x.day >= w && x.day <= addDays(w, 6)); return { x: w, y: xs.length ? Math.round(xs.reduce((s, x) => s + x[k], 0) / xs.length) : 0, label: `Semana de ${fmtDate(w)} (${xs.length} dias)` }; });
  const plannedCount = days.length * d.dietMeals.length;
  const asPlanned = logs.filter((l) => l.planMealId && l.asPlanned).length;
  const logged = logs.filter((l) => l.planMealId).length;
  const waterDays = dateRange(R.start, R.end).map((day) => ({ x: day, y: d.water.filter((w) => w.date === day).reduce((s, w) => s + w.ml, 0) / 1000 })).filter((x) => x.y > 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Card className="!p-3"><Stat label="Média calórica" value={fmtNum(daily.length ? daily.reduce((s, x) => s + x.kcal, 0) / daily.length : null)} unit="kcal" sub={`${daily.length} dias com registro`} /></Card>
        <Card className="!p-3"><Stat label="Média de proteína" value={fmtNum(daily.length ? daily.reduce((s, x) => s + x.p, 0) / daily.length : null)} unit="g" sub={`meta ${d.profile.proteinTarget} g`} /></Card>
        <Card className="!p-3 col-span-2">
          <Stat label="Aderência ao planejamento" value={plannedCount ? `${Math.round((asPlanned / plannedCount) * 100)}%` : '—'} sub={`${asPlanned} refeições como planejado · ${logged - asPlanned} alteradas · ${plannedCount - logged} sem registro (nos dias registrados)`} />
          <div className="mt-2"><Bar value={asPlanned} max={plannedCount} /></div>
        </Card>
      </div>
      <ChartCard title="Média calórica semanal" sub="kcal/dia"><BarsChart data={weekAvg('kcal')} unit="kcal" highlightLast /></ChartCard>
      <ChartCard title="Média proteica semanal" sub="g/dia"><BarsChart data={weekAvg('p')} unit="g" highlightLast /></ChartCard>
      <ChartCard title="Calorias por dia" sub="kcal"><TrendChart data={daily.map((x) => ({ x: x.day, y: x.kcal }))} unit="kcal" /></ChartCard>
      <ChartCard title="Hidratação" sub="litros/dia"><BarsChart data={waterDays.slice(-30)} unit="L" color="var(--future)" fmt={(v) => fmtNum(v, 1)} /></ChartCard>
      <SectionTitle>Histórico de refeições</SectionTitle>
      {[...days].reverse().slice(0, 14).map((day) => { const t = sumLogs(logs.filter((l) => l.date === day)); return (
        <Card key={day} className="!p-3"><div className="flex justify-between text-sm"><b>{fmtDate(day)}</b><span className="tabular">{fmtNum(t.kcal)} kcal · P {fmtNum(t.p)} g · C {fmtNum(t.c)} · G {fmtNum(t.f)}</span></div>
          <div className="text-xs text-mute">{logs.filter((l) => l.date === day).length} refeição(ões)</div></Card>
      ); })}
    </>
  );
}

// ---------------- GERAL ----------------
function General({ R }: RP) {
  const { data: d } = useApp();
  const ws = inR(d.workouts.filter((w) => w.status === 'done'), R);
  const acts = inR(d.activities, R);
  const days = dateRange(R.start, R.end > today() ? today() : R.end);
  let planned = 0, matched = 0;
  const active = new Set<string>();
  for (const day of days) {
    const p = plannedForDate(day, d.slots, d.overrides).filter((x) => !x.optional);
    const done = doneForDate(day, d.workouts, d.activities);
    if (done.length) active.add(day);
    const m = matchPlan(p, done); planned += p.length; matched += m.filter(Boolean).length;
  }
  const activeSec = ws.reduce((s, w) => s + w.durationSec, 0) + acts.reduce((s, a) => s + (a.durationSec ?? 0), 0);
  const freq: Record<SportKind, number> = { strength: ws.length, run: 0, cardio: 0, hyrox: 0, crossfit: 0, other: 0 };
  for (const a of acts) freq[a.sport]++;
  const maxF = Math.max(1, ...Object.values(freq));
  const ach = computeAchievements(d);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Card className="!p-3"><Stat label="Treinos realizados" value={ws.length + acts.length} accent /></Card>
        <Card className="!p-3"><Stat label="Conclusão do plano" value={planned ? `${Math.round((matched / planned) * 100)}%` : '—'} sub={`${matched}/${planned} sessões`} /></Card>
        <Card className="!p-3"><Stat label="Tempo de atividade" value={fmtDuration(activeSec, false)} /></Card>
        <Card className="!p-3"><Stat label="Dias ativos / descanso" value={`${active.size} / ${days.length - active.size}`} /></Card>
      </div>
      <ChartCard title="Frequência por modalidade">
        {(Object.keys(freq) as SportKind[]).map((k) => (
          <div key={k} className="mb-2"><div className="flex justify-between text-sm"><span className="flex items-center gap-2"><i className="w-2 h-2 rounded-full" style={{ background: SPORT_META[k].color }} />{SPORT_META[k].label}</span><span className="tabular">{freq[k]}</span></div><Bar value={freq[k]} max={maxF} color={SPORT_META[k].color} /></div>
        ))}
      </ChartCard>
      <Heatmap />
      {d.profile.achievementsEnabled && (
        <>
          <SectionTitle>Conquistas</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {ach.map((a) => (
              <Card key={a.id} className={cx('!p-3', !a.done && 'opacity-50')}>
                <Award size={20} className={a.done ? 'text-accent' : 'text-mute'} />
                <div className="font-semibold text-sm mt-1">{a.title}</div><div className="text-xs text-mute">{a.desc}</div>
                {!a.done && a.progress && <div className="text-xs tabular mt-1">{a.progress}</div>}
              </Card>
            ))}
          </div>
          <p className="text-[11px] text-mute px-1">Conquistas são discretas e opcionais. Descanso e recuperação fazem parte do plano — nunca treine lesionado para manter sequências.</p>
        </>
      )}
    </>
  );
}

export function Heatmap() {
  const { data: d } = useApp();
  const [year, setYear] = useState(new Date().getFullYear());
  const counts: Record<string, number> = {};
  for (const w of d.workouts) if (w.status === 'done') counts[w.date] = (counts[w.date] ?? 0) + 1;
  for (const a of d.activities) counts[a.date] = (counts[a.date] ?? 0) + 1;
  const first = `${year}-01-01`;
  const startGrid = weekStart(first);
  const cols: string[][] = [];
  for (let w = startGrid; w <= `${year}-12-31`; w = addDays(w, 7)) cols.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  const total = Object.entries(counts).filter(([k]) => k.startsWith(String(year))).reduce((s, [, v]) => s + v, 0);
  const color = (n: number) => (n === 0 ? 'var(--card2)' : n === 1 ? 'color-mix(in srgb, var(--accent) 45%, var(--card2))' : n === 2 ? 'color-mix(in srgb, var(--accent) 75%, var(--card2))' : 'var(--accent)');
  return (
    <ChartCard title="Mapa de frequência anual" sub={`${total} atividades em ${year}`} right={<div className="flex gap-1"><IconButton label="Ano anterior" className="!h-8 !w-8" onClick={() => setYear(year - 1)}><ChevronLeft size={14} /></IconButton><IconButton label="Próximo ano" className="!h-8 !w-8" onClick={() => setYear(year + 1)} disabled={year >= new Date().getFullYear()}><ChevronRight size={14} /></IconButton></div>}>
      <div className="overflow-x-auto no-scrollbar">
        <div className="flex gap-[3px] w-max">
          {cols.map((c, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {c.map((day) => <div key={day} title={`${fmtDate(day)}: ${counts[day] ?? 0} atividade(s)`} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: day.startsWith(String(year)) ? color(counts[day] ?? 0) : 'transparent' }} />)}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-1 justify-end mt-2 text-[10px] text-mute">Menos{[0, 1, 2, 3].map((n) => <i key={n} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: color(n) }} />)}Mais</div>
    </ChartCard>
  );
}

// ---------------- RELATÓRIO ----------------
function Report() {
  const { data: d } = useApp();
  const [ws, setWs] = useState(weekStart(today()));
  const r = weeklyReport(d, ws);
  const sections = [...new Set(r.lines.map((l) => l.section))];
  const stamp = today();
  return (
    <>
      <div className="flex items-center gap-2 no-print">
        <IconButton label="Semana anterior" onClick={() => setWs(addDays(ws, -7))}><ChevronLeft size={18} /></IconButton>
        <div className="flex-1 text-center font-semibold">{fmtDate(ws)} – {fmtDate(addDays(ws, 6))}</div>
        <IconButton label="Próxima semana" onClick={() => setWs(addDays(ws, 7))} disabled={addDays(ws, 7) > today()}><ChevronRight size={18} /></IconButton>
      </div>
      <div className="print-only"><h1>Hybrid Performance — Relatório semanal</h1><p>{fmtDate(ws, { day: '2-digit', month: 'long', year: 'numeric' })} a {fmtDate(addDays(ws, 6), { day: '2-digit', month: 'long', year: 'numeric' })}</p></div>
      {r.lines.length === 0 ? <Empty title="Dados insuficientes" text="Registre treinos, refeições e medidas para gerar o relatório da semana." /> : (
        <Card className="space-y-3">
          {sections.map((s) => (
            <div key={s}><div className="text-xs uppercase font-semibold text-accent mb-0.5">{s}</div>{r.lines.filter((l) => l.section === s).map((l, i) => <p key={i} className="text-sm">{l.text}</p>)}</div>
          ))}
          {r.tips.length > 0 && <div><div className="text-xs uppercase font-semibold text-future mb-0.5">Sugestões para a próxima semana</div>{r.tips.map((t, i) => <p key={i} className="text-sm">• {t}</p>)}</div>}
          <p className="text-[11px] text-mute">Conclusões geradas apenas a partir dos seus registros. Não substituem orientação profissional.</p>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-2 no-print">
        <Button icon={<Printer size={16} />} onClick={() => window.print()}>Exportar PDF</Button>
        <Button icon={<FileDown size={16} />} onClick={() => downloadFile(`treinos-${stamp}.csv`, workoutsCSV(d.workouts.filter((w) => w.status === 'done')), 'text/csv')}>Treinos CSV</Button>
        <Button icon={<FileDown size={16} />} onClick={() => downloadFile(`atividades-${stamp}.csv`, activitiesCSV(d.activities), 'text/csv')}>Atividades CSV</Button>
        <Button icon={<FileDown size={16} />} onClick={() => downloadFile(`evolucao-corporal-${stamp}.csv`, bodyCSV(d.body), 'text/csv')}>Evolução CSV</Button>
      </div>
      <p className="text-[11px] text-mute no-print">No iPhone, “Exportar PDF” abre a impressão: toque em Compartilhar › Salvar em Arquivos para gerar o PDF.</p>
      <Badge color="var(--mute)">Semana {r.summary.start.split('-').reverse().join('/')}</Badge>
    </>
  );
}
