import { useState } from 'react';
import { ChevronLeft, ChevronRight, Check, Pencil, Plus, Droplets, Undo2, Trash2, Info } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, IconButton, Bar, Ring, SectionTitle, Badge, cx } from '../../components/ui';
import { MealLogEditor } from './MealEditor';
import { DietChat } from './DietChat';
import { save, remove } from '../../db/db';
import type { MealLog, WaterLog } from '../../db/types';
import { sumItems, sumLogs } from '../../lib/nutrition';
import { today, addDays, fmtLongDate, fmtNum, parseISO, nowTime } from '../../lib/date';
import { plannedForDate } from '../../lib/plan';
import { toast } from '../../components/toast';

export default function Diet() {
  const { data: d } = useApp();
  const [date, setDate] = useState(() => { const s = sessionStorage.getItem('nutritionDate'); sessionStorage.removeItem('nutritionDate'); return s ?? today(); });
  const [edit, setEdit] = useState<Partial<MealLog> | null>(null);
  const logs = d.mealLogs.filter((l) => l.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const eaten = sumLogs(logs);
  const plannedTot = sumItems(d.dietMeals.flatMap((m) => m.items));
  const kcalTarget = d.profile.kcalByWeekday[parseISO(date).getDay()];
  const water = d.water.filter((w) => w.date === date);
  const waterMl = water.reduce((s, w) => s + w.ml, 0);
  const sessions = plannedForDate(date, d.slots, d.overrides).filter((p) => !p.optional);
  const doubleDay = sessions.length >= 2;
  const longRun = sessions.some((s) => /long/i.test(s.label));
  const pLeft = d.profile.proteinTarget - eaten.p;
  const extras = logs.filter((l) => !l.planMealId);

  const markAsPlanned = async (mealId: string) => {
    const m = d.dietMeals.find((x) => x.id === mealId)!;
    await save<MealLog>('mealLogs', { date, time: m.time, name: m.name, planMealId: m.id, items: m.items.map((i) => ({ ...i })), asPlanned: true, source: 'plan' });
    toast(`${m.name} registrado como planejado`);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <IconButton label="Dia anterior" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></IconButton>
        <button className="flex-1 text-center font-semibold" onClick={() => setDate(today())}>{date === today() ? 'Hoje' : fmtLongDate(date)}</button>
        <IconButton label="Próximo dia" onClick={() => setDate(addDays(date, 1))} disabled={date >= today()}><ChevronRight size={18} /></IconButton>
      </div>

      <Card>
        <div className="flex items-center gap-4">
          <Ring value={eaten.kcal} max={kcalTarget} size={86} stroke={8}>
            <div><div className="text-lg font-bold tabular leading-none">{fmtNum(eaten.kcal)}</div><div className="text-[10px] text-mute">de {fmtNum(kcalTarget)} kcal</div></div>
          </Ring>
          <div className="flex-1 space-y-2">
            {[
              { l: 'Proteína', v: eaten.p, m: d.profile.proteinTarget, c: 'var(--accent)' },
              { l: 'Carboidratos', v: eaten.c, m: d.profile.carbTarget, c: 'var(--c-cardio)' },
              { l: 'Gorduras', v: eaten.f, m: d.profile.fatTarget, c: 'var(--c-hyrox)' },
            ].map((x) => (
              <div key={x.l}>
                <div className="flex justify-between text-xs"><span>{x.l}</span><span className="tabular text-mute">{fmtNum(x.v)}/{x.m} g</span></div>
                <Bar value={x.v} max={x.m} color={x.c} />
              </div>
            ))}
          </div>
        </div>
        <div className="text-xs text-mute mt-3">
          {logs.length === 0 ? 'Nenhuma refeição registrada neste dia.' : pLeft > 0 ? `Você consumiu ${fmtNum(eaten.p)} g de proteína até agora. Faltam ${fmtNum(pLeft)} g para sua meta diária.` : `Meta de proteína atingida (${fmtNum(eaten.p)} g).`}
        </div>
        <div className="text-[11px] text-mute mt-1 flex gap-1"><Info size={12} className="shrink-0 mt-0.5" />Metas são estimativas iniciais e podem ser ajustadas em Perfil. Valores dos alimentos são aproximados.</div>
      </Card>

      <DietChat date={date} onReview={setEdit} />

      {(doubleDay || longRun) && (
        <Card className="!bg-card2 text-sm">
          {doubleDay && <div><b>Dia de treino duplo.</b> Considere acrescentar uma fonte de carboidrato antes e depois das sessões (ex.: banana, tapioca, arroz).</div>}
          {longRun && <div className={cx(doubleDay && 'mt-1')}><b>Dia de longão.</b> Registre géis e hidratação no formulário da corrida.</div>}
        </Card>
      )}

      <Card>
        <div className="flex items-center gap-3">
          <Droplets className="text-future" />
          <div className="flex-1">
            <div className="flex justify-between text-sm"><span className="font-medium">Hidratação</span><span className="tabular text-mute">{fmtNum(waterMl / 1000, 2)} / {fmtNum(d.profile.waterTargetMl / 1000, 1)} L</span></div>
            <Bar value={waterMl} max={d.profile.waterTargetMl} color="var(--future)" />
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          {[200, 300, 500].map((ml) => <Button key={ml} size="sm" className="flex-1" onClick={async () => { await save<WaterLog>('water', { date, ml, time: nowTime() }); toast(`+${ml} ml`); }}>+{ml} ml</Button>)}
          <IconButton label="Desfazer último" disabled={!water.length} onClick={async () => { const last = [...water].sort((a, b) => b.createdAt - a.createdAt)[0]; if (last) await remove('water', last.id); }}><Undo2 size={16} /></IconButton>
        </div>
      </Card>

      <SectionTitle action={<span className="text-xs text-mute tabular">Plano: {fmtNum(plannedTot.kcal)} kcal · {fmtNum(plannedTot.p)} g P</span>}>Refeições planejadas</SectionTitle>
      {d.dietMeals.map((m) => {
        const log = logs.find((l) => l.planMealId === m.id);
        const pt = sumItems(m.items);
        const lt = log ? sumItems(log.items) : null;
        return (
          <Card key={m.id} className={cx(log && '!bg-card')}>
            <div className="flex items-start gap-3">
              <div className="text-sm font-bold tabular text-mute w-12 pt-0.5">{m.time}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2"><span className="font-semibold">{m.name}</span>{log && <Badge color={log.asPlanned ? 'var(--ok)' : 'var(--warn)'}>{log.asPlanned ? 'como planejado' : 'alterado'}</Badge>}</div>
                <div className="text-xs text-mute mt-0.5"><span className="uppercase font-semibold text-[10px]">Planejado:</span> {m.items.map((i) => `${i.name} (${i.grams} g)`).join(', ')}</div>
                <div className="text-xs text-mute tabular">{fmtNum(pt.kcal)} kcal · P {fmtNum(pt.p)} g · C {fmtNum(pt.c)} g · G {fmtNum(pt.f)} g</div>
                {log && !log.asPlanned && lt && (
                  <div className="text-xs mt-1"><span className="uppercase font-semibold text-[10px] text-accent">Consumido:</span> {log.items.map((i) => `${i.name} (${i.grams} g)`).join(', ')}<div className="tabular text-mute">{fmtNum(lt.kcal)} kcal · P {fmtNum(lt.p)} g</div></div>
                )}
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              {log ? (
                <>
                  <Button size="sm" className="flex-1" icon={<Pencil size={14} />} onClick={() => setEdit(log)}>Editar consumo</Button>
                  <IconButton label="Desmarcar refeição" onClick={async () => { await remove('mealLogs', log.id); toast('Registro removido'); }}><Trash2 size={16} /></IconButton>
                </>
              ) : (
                <>
                  <Button size="sm" variant="primary" className="flex-1" icon={<Check size={14} />} onClick={() => markAsPlanned(m.id)}>Comi como planejado</Button>
                  <Button size="sm" className="flex-1" icon={<Pencil size={14} />} onClick={() => setEdit({ date, time: m.time, name: m.name, planMealId: m.id, items: m.items.map((i) => ({ ...i })), source: 'manual' })}>Comi diferente</Button>
                </>
              )}
            </div>
          </Card>
        );
      })}

      <SectionTitle>Fora do plano</SectionTitle>
      {extras.map((l) => {
        const t = sumItems(l.items);
        return (
          <Card key={l.id} className="!p-3" onClick={() => setEdit(l)}>
            <div className="flex justify-between"><span className="font-semibold text-sm">{l.time} · {l.name}{l.photoId ? ' 📷' : ''}</span><span className="text-sm tabular">{fmtNum(t.kcal)} kcal</span></div>
            <div className="text-xs text-mute truncate">{l.items.map((i) => i.name).join(', ')} · P {fmtNum(t.p)} g</div>
          </Card>
        );
      })}
      <Button className="w-full" icon={<Plus size={16} />} onClick={() => setEdit({ date, time: nowTime(), name: 'Refeição extra', planMealId: null, items: [], source: 'manual' })}>Registrar refeição / lanche</Button>

      {edit && <MealLogEditor log={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
