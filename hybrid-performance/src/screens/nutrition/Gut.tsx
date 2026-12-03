import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, AlertTriangle, Plus } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Field, Scale, Button, IconButton, Input, NumInput, SectionTitle, Empty, cx } from '../../components/ui';
import { ChartCard, TrendChart } from '../../components/charts';
import { save } from '../../db/db';
import type { GutLog } from '../../db/types';
import { today, addDays, fmtLongDate, fmtDate, fmtNum } from '../../lib/date';
import { norm } from '../../lib/nutrition';
import { toast } from '../../components/toast';

export const MONITORED = ['Feijão', 'Leite', 'Produtos zero lactose', 'Proteína vegana', 'Cebola', 'Alho', 'Adoçantes', 'Café', 'Glúten', 'Fritura', 'Álcool'];
const TAG_MAP: Record<string, string> = { 'feijão': 'Feijão', leite: 'Leite', lactose: 'Leite', 'zero lactose': 'Produtos zero lactose', 'proteína vegana': 'Proteína vegana', cebola: 'Cebola', alho: 'Alho', 'adoçantes': 'Adoçantes', 'café': 'Café', 'glúten': 'Glúten' };
const BRISTOL = ['1 · Bolinhas duras', '2 · Salsicha encaroçada', '3 · Salsicha com rachaduras', '4 · Lisa e macia', '5 · Pedaços macios', '6 · Pastosa', '7 · Líquida'];

const empty = (date: string): Partial<GutLog> => ({ date, bloating: 0, gas: 0, pain: 0, constipation: 0, diarrhea: 0, bowelMovements: 1, bristol: null, foods: [], symptomTime: '', sleepQuality: null, stress: null, notes: '' });

/** Associação alimento × inchaço: compara médias com e sem o alimento. Hipótese, não diagnóstico. */
export function foodAssociations(logs: GutLog[], minDays = 3) {
  const foods = [...new Set(logs.flatMap((l) => l.foods))];
  return foods.map((f) => {
    const w = logs.filter((l) => l.foods.includes(f)), wo = logs.filter((l) => !l.foods.includes(f));
    const avg = (xs: GutLog[]) => xs.reduce((s, l) => s + (l.bloating + l.pain + l.gas) / 3, 0) / xs.length;
    if (w.length < minDays || wo.length < minDays) return { food: f, with: w.length, without: wo.length, diff: null as number | null };
    return { food: f, with: w.length, without: wo.length, diff: avg(w) - avg(wo) };
  }).sort((a, b) => (b.diff ?? -99) - (a.diff ?? -99));
}

export default function Gut() {
  const { data: d } = useApp();
  const [date, setDate] = useState(today());
  const existing = d.gut.find((g) => g.date === date);
  const [g, setG] = useState<Partial<GutLog>>(existing ?? empty(date));
  const [custom, setCustom] = useState('');
  useEffect(() => {
    if (existing) { setG(existing); return; }
    // sugere alimentos monitorados a partir das refeições registradas no dia
    const names = d.mealLogs.filter((l) => l.date === date).flatMap((l) => l.items.map((i) => norm(i.name)));
    const sug = new Set<string>();
    for (const n of names) for (const [k, v] of Object.entries(TAG_MAP)) if (n.includes(norm(k))) sug.add(v);
    if (names.some((n) => n.includes('true vegan') || n.includes('proteina vegetal'))) sug.add('Proteína vegana');
    if (names.some((n) => n.includes('cafe'))) sug.add('Café');
    setG({ ...empty(date), foods: [...sug] });
  }, [date, existing?.id, existing?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<GutLog>) => setG((x) => ({ ...x, ...p }));
  const allFoods = [...new Set([...MONITORED, ...d.gut.flatMap((x) => x.foods), ...(g.foods ?? [])])];
  const assoc = useMemo(() => foodAssociations(d.gut), [d.gut]);
  const hist = [...d.gut].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <IconButton label="Dia anterior" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></IconButton>
        <div className="flex-1 text-center font-semibold">{date === today() ? 'Hoje' : fmtLongDate(date)}</div>
        <IconButton label="Próximo dia" onClick={() => setDate(addDays(date, 1))} disabled={date >= today()}><ChevronRight size={18} /></IconButton>
      </div>
      <Card className="space-y-4">
        <Field label="Inchaço abdominal (0–10)"><Scale value={g.bloating ?? 0} onChange={(v) => set({ bloating: v ?? 0 })} labels={['nenhum', 'intenso']} /></Field>
        <Field label="Gases (0–10)"><Scale value={g.gas ?? 0} onChange={(v) => set({ gas: v ?? 0 })} /></Field>
        <Field label="Dor abdominal (0–10)"><Scale value={g.pain ?? 0} onChange={(v) => set({ pain: v ?? 0 })} /></Field>
        <Field label="Constipação (0–10)"><Scale value={g.constipation ?? 0} onChange={(v) => set({ constipation: v ?? 0 })} /></Field>
        <Field label="Diarreia (0–10)"><Scale value={g.diarrhea ?? 0} onChange={(v) => set({ diarrhea: v ?? 0 })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Evacuações no dia"><NumInput value={g.bowelMovements} decimals={false} min={0} max={20} onChange={(v) => set({ bowelMovements: v ?? 0 })} /></Field>
          <Field label="Início dos sintomas"><Input type="time" value={g.symptomTime ?? ''} onChange={(e) => set({ symptomTime: e.target.value })} /></Field>
        </div>
        <Field label="Escala de Bristol">
          <div className="grid grid-cols-1 gap-1">
            {BRISTOL.map((b, i) => (
              <button key={b} onClick={() => set({ bristol: g.bristol === i + 1 ? null : i + 1 })} className={cx('text-left text-sm rounded-lg px-3 py-2', g.bristol === i + 1 ? 'bg-accent text-accentfg' : 'bg-card2')}>{b}</button>
            ))}
          </div>
        </Field>
        <Field label="Alimentos consumidos (monitorados)" hint="Sugeridos a partir das refeições registradas no dia. Toque para marcar/desmarcar.">
          <div className="flex flex-wrap gap-2">
            {allFoods.map((f) => {
              const on = g.foods?.includes(f);
              return <button key={f} onClick={() => set({ foods: on ? g.foods!.filter((x) => x !== f) : [...(g.foods ?? []), f] })} className={cx('rounded-full px-3 py-1.5 text-sm border', on ? 'bg-accent text-accentfg border-accent' : 'border-line text-mute')}>{f}</button>;
            })}
          </div>
          <div className="flex gap-2 mt-2"><Input placeholder="Outro alimento" value={custom} onChange={(e) => setCustom(e.target.value)} /><Button icon={<Plus size={16} />} onClick={() => { if (custom.trim()) { set({ foods: [...(g.foods ?? []), custom.trim()] }); setCustom(''); } }} /></div>
        </Field>
        <Field label="Qualidade do sono (1–5)"><Scale value={g.sleepQuality ?? null} onChange={(v) => set({ sleepQuality: v })} min={1} max={5} labels={['ruim', 'ótima']} /></Field>
        <Field label="Estresse percebido (1–5)"><Scale value={g.stress ?? null} onChange={(v) => set({ stress: v })} min={1} max={5} labels={['baixo', 'alto']} /></Field>
        <Field label="Observações"><textarea className="field min-h-16" value={g.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Button variant="primary" size="lg" onClick={async () => { await save<GutLog>('gut', { ...(g as GutLog), date }); toast('Registro intestinal salvo'); }}>{existing ? 'Atualizar registro' : 'Salvar registro'}</Button>
      </Card>

      <SectionTitle>Histórico</SectionTitle>
      <ChartCard title="Inchaço abdominal" sub="0–10"><TrendChart data={hist.map((x) => ({ x: x.date, y: x.bloating }))} color="var(--warn)" /></ChartCard>
      <ChartCard title="Dor abdominal" sub="0–10"><TrendChart data={hist.map((x) => ({ x: x.date, y: x.pain }))} color="var(--bad)" /></ChartCard>

      <SectionTitle>Possíveis associações</SectionTitle>
      <Card>
        <div className="flex gap-2 text-xs text-warn mb-3"><AlertTriangle size={14} className="shrink-0" />Hipóteses para discutir com seu médico ou nutricionista. Correlação não é causa e o app não diagnostica intolerâncias.</div>
        {assoc.length === 0 ? <Empty title="Sem dados suficientes" text="Registre sintomas e alimentos por alguns dias para ver comparações." /> : assoc.map((a) => (
          <div key={a.food} className="flex items-center gap-2 py-1.5 border-b border-line/40 text-sm">
            <span className="flex-1">{a.food}</span>
            {a.diff == null ? <span className="text-xs text-mute">dados insuficientes ({a.with} com / {a.without} sem)</span> : (
              <span className={cx('text-xs tabular font-semibold', a.diff >= 1.5 ? 'text-bad' : a.diff >= 0.5 ? 'text-warn' : 'text-mute')}>
                {a.diff > 0 ? '+' : ''}{fmtNum(a.diff, 1)} pts de sintomas nos dias com este alimento
              </span>
            )}
          </div>
        ))}
        <p className="text-[11px] text-mute mt-2">Pontuação = média de inchaço, dor e gases. Exige ao menos 3 dias com e 3 sem o alimento.</p>
      </Card>
      <div className="space-y-1">
        {[...d.gut].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14).map((x) => (
          <Card key={x.id} className="!p-3" onClick={() => setDate(x.date)}>
            <div className="flex justify-between text-sm"><b>{fmtDate(x.date)}</b><span className="text-mute tabular">Inchaço {x.bloating} · Dor {x.pain} · Gases {x.gas}{x.bristol ? ` · Bristol ${x.bristol}` : ''}</span></div>
            {x.foods.length > 0 && <div className="text-xs text-mute truncate">{x.foods.join(', ')}</div>}
          </Card>
        ))}
      </div>
    </div>
  );
}
