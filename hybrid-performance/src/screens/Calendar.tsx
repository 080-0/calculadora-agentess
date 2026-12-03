import { useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, Pencil, CalendarClock, X, Undo2, Dumbbell } from 'lucide-react';
import { useApp } from '../app-context';
import { Sheet, Button, IconButton, Card, cx, Badge, Input, Field, Empty } from '../components/ui';
import { MONTHS, WEEKDAYS_ABBR, iso, today, fmtLongDate, addDays, parseISO, fmtNum, fmtDuration } from '../lib/date';
import { plannedForDate, doneForDate, dayStatus, matchPlan, STATUS_COLOR, STATUS_LABEL, type PlannedItem } from '../lib/plan';
import { SPORT_META } from '../lib/sports';
import { sumLogs } from '../lib/nutrition';
import { workoutStats } from '../lib/strength';
import { remove, save } from '../db/db';
import type { PlanOverride, SportKind } from '../db/types';
import { toast } from '../components/toast';

export function CalendarSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: d, openDay } = useApp();
  const [cursor, setCursor] = useState(() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; });
  const t = today();
  const first = new Date(cursor.y, cursor.m, 1);
  const offset = (first.getDay() + 6) % 7; // semana começa na segunda
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - offset + 1;
    return day >= 1 && day <= daysInMonth ? iso(new Date(cursor.y, cursor.m, day)) : null;
  });
  const monthPrefix = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`;
  const monthDone = d.workouts.filter((w) => w.status === 'done' && w.date.startsWith(monthPrefix)).length + d.activities.filter((a) => a.date.startsWith(monthPrefix)).length;
  const move = (n: number) => setCursor((c) => { const m = c.m + n; return { y: c.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; });

  return (
    <Sheet open={open} onClose={onClose} title="Calendário" full>
      <div className="flex items-center gap-2 mb-3">
        <IconButton label="Mês anterior" onClick={() => move(-1)}><ChevronLeft size={20} /></IconButton>
        <div className="flex-1 text-center">
          <div className="text-xl font-bold">{MONTHS[cursor.m]}</div>
          <select aria-label="Ano" value={cursor.y} onChange={(e) => setCursor((c) => ({ ...c, y: +e.target.value }))} className="bg-transparent text-mute text-sm text-center">
            {Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 8 + i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <IconButton label="Próximo mês" onClick={() => move(1)}><ChevronRight size={20} /></IconButton>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-mute font-semibold mb-1">
        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((w) => <div key={w}>{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <div key={i} />;
          const planned = plannedForDate(date, d.slots, d.overrides);
          const done = doneForDate(date, d.workouts, d.activities);
          const st = dayStatus(date, planned, done, t);
          const hasFood = d.mealLogs.some((l) => l.date === date);
          const kinds = [...new Set([...done.map((x) => x.kind), ...planned.filter((p) => !p.optional).map((p) => p.kind)])].slice(0, 4);
          return (
            <button key={date} onClick={() => openDay(date)} className={cx('aspect-square rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95', date === t ? 'ring-2 ring-accent' : '', 'bg-card')} aria-label={`${date} ${STATUS_LABEL[st]}`}>
              <span className="text-[15px] font-semibold tabular" style={{ color: st === 'rest' ? 'var(--fg)' : STATUS_COLOR[st] }}>{parseISO(date).getDate()}</span>
              <span className="flex gap-0.5 h-1.5">{kinds.map((k) => <i key={k} className="w-1.5 h-1.5 rounded-full" style={{ background: SPORT_META[k].color, opacity: done.some((x) => x.kind === k) ? 1 : 0.35 }} />)}</span>
              {hasFood && <span className="w-1 h-1 rounded-full bg-mute" />}
            </button>
          );
        })}
      </div>
      <Card className="mt-4">
        <div className="text-sm"><b className="tabular">{monthDone}</b> atividade(s) realizada(s) em {MONTHS[cursor.m].toLowerCase()}.</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[11px] text-mute">
          {(['strength', 'run', 'cardio', 'hyrox', 'crossfit', 'other'] as const).map((k) => <span key={k} className="flex items-center gap-1"><i className="w-2 h-2 rounded-full" style={{ background: SPORT_META[k].color }} />{SPORT_META[k].label}</span>)}
          <span className="flex items-center gap-1"><i className="w-1.5 h-1.5 rounded-full bg-mute" />Alimentação registrada</span>
        </div>
        <div className="text-[11px] text-mute mt-2">Cor do número: verde concluído · amarelo parcial · vermelho não realizado · azul programado. Ponto apagado = planejado.</div>
      </Card>
      <Button className="mt-3 w-full" onClick={() => { const n = new Date(); setCursor({ y: n.getFullYear(), m: n.getMonth() }); }}>Ir para hoje</Button>
    </Sheet>
  );
}

export function DaySheet({ date, onClose }: { date: string; onClose: () => void }) {
  const app = useApp();
  const d = app.data;
  const [moving, setMoving] = useState<PlannedItem | null>(null);
  const [moveTo, setMoveTo] = useState(addDays(date, 1));
  const planned = plannedForDate(date, d.slots, d.overrides);
  const done = doneForDate(date, d.workouts, d.activities);
  const matched = matchPlan(planned, done);
  const st = dayStatus(date, planned, done);
  const workouts = d.workouts.filter((w) => w.date === date);
  const acts = d.activities.filter((a) => a.date === date);
  const meals = d.mealLogs.filter((l) => l.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const food = sumLogs(meals);
  const water = d.water.filter((w) => w.date === date).reduce((s, w) => s + w.ml, 0);
  const body = d.body.filter((b) => b.date === date);
  const gut = d.gut.find((g) => g.date === date);
  const ck = d.checkins.find((c) => c.date === date);
  const skipped = d.overrides.filter((o) => o.date === date);

  const skip = async (p: PlannedItem) => {
    await save<PlanOverride>('planOverrides', { date: p.movedFrom ?? date, slotId: p.slotId, action: 'skip' });
    toast('Treino removido deste dia');
  };
  const doMove = async () => {
    if (!moving) return;
    const orig = moving.movedFrom ?? date;
    const existing = d.overrides.find((o) => o.date === orig && o.slotId === moving.slotId);
    await save<PlanOverride>('planOverrides', { ...(existing ?? {}), date: orig, slotId: moving.slotId, action: 'move', toDate: moveTo, toTime: moving.time });
    setMoving(null);
    toast(`Reprogramado para ${fmtLongDate(moveTo)}`);
  };
  const start = (p: PlannedItem) => {
    if (p.kind === 'strength') void app.startWorkout(p.templateId, date);
    else if (p.kind !== 'rest') app.openActivity(p.kind, { date, subtype: /long/i.test(p.label) ? 'Longão' : undefined });
  };

  return (
    <Sheet open onClose={onClose} title={<span >{fmtLongDate(date)}</span>}>
      <div className="flex items-center gap-2 mb-3">
        <Badge color={STATUS_COLOR[st]}>{STATUS_LABEL[st]}</Badge>
        {date === today() && <Badge>Hoje</Badge>}
      </div>

      <h3 className="font-semibold mb-2">Planejado</h3>
      {planned.length === 0 && <p className="text-sm text-mute mb-2">Descanso — nenhum treino programado.</p>}
      {planned.map((p, i) => {
        const M = SPORT_META[p.kind];
        return (
          <div key={p.slotId + i} className="flex items-center gap-2 py-2 border-b border-line/50">
            <M.icon size={18} style={{ color: M.color }} />
            <div className="flex-1 min-w-0">
              <div className={cx('text-sm font-medium truncate', matched[i] && 'line-through text-mute')}>{p.label}</div>
              <div className="text-xs text-mute">{p.time || p.period || '—'}{p.optional ? ' · opcional' : ''}{p.movedFrom ? ` · movido de ${p.movedFrom.split('-').reverse().slice(0, 2).join('/')}` : ''}</div>
            </div>
            {!matched[i] && <Button size="sm" variant="primary" onClick={() => start(p)}>{date < today() ? 'Registrar' : 'Iniciar'}</Button>}
            <IconButton label="Reprogramar" onClick={() => { setMoving(p); setMoveTo(addDays(date, 1)); }}><CalendarClock size={16} /></IconButton>
            <IconButton label="Remover deste dia" onClick={() => skip(p)}><X size={16} /></IconButton>
          </div>
        );
      })}
      {skipped.length > 0 && (
        <div className="mt-2 space-y-1">
          {skipped.map((o) => {
            const s = d.slots.find((x) => x.id === o.slotId);
            return (
              <div key={o.id} className="flex items-center gap-2 text-xs text-mute">
                <span className="flex-1">{s?.label ?? 'Treino'} — {o.action === 'skip' ? 'removido' : `movido para ${o.toDate?.split('-').reverse().join('/')}`}</span>
                <Button size="sm" variant="ghost" icon={<Undo2 size={14} />} onClick={() => remove('planOverrides', o.id)}>Desfazer</Button>
              </div>
            );
          })}
        </div>
      )}
      {moving && (
        <Card className="mt-3 !bg-card2">
          <Field label={`Reprogramar “${moving.label}” para`}><Input type="date" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} /></Field>
          <div className="flex gap-2 mt-3"><Button className="flex-1" onClick={() => setMoving(null)}>Cancelar</Button><Button className="flex-1" variant="primary" onClick={doMove}>Confirmar</Button></div>
        </Card>
      )}

      <h3 className="font-semibold mt-5 mb-2">Realizado</h3>
      {workouts.length + acts.length === 0 && <p className="text-sm text-mute">Nenhuma atividade registrada.</p>}
      {workouts.map((w) => {
        const s = workoutStats(w);
        return (
          <div key={w.id} className="flex items-center gap-2 py-2 border-b border-line/50">
            <Dumbbell size={18} style={{ color: SPORT_META.strength.color }} />
            <div className="flex-1 min-w-0" onClick={() => app.openWorkout(w.id)}>
              <div className="text-sm font-medium truncate">{w.templateName}{w.status === 'in_progress' && ' (em andamento)'}</div>
              <div className="text-xs text-mute">{fmtDuration(w.durationSec, false)} · {s.sets} séries · {fmtNum(s.volume)} kg{s.partial ? ' (parcial)' : ''}</div>
            </div>
            <IconButton label="Editar" onClick={() => app.openWorkout(w.id)}><Pencil size={16} /></IconButton>
            <IconButton label="Excluir" onClick={async () => { if (confirm('Excluir este treino do histórico?')) { await remove('workouts', w.id); toast('Treino excluído'); } }}><Trash2 size={16} /></IconButton>
          </div>
        );
      })}
      {acts.map((a) => {
        const M = SPORT_META[a.sport];
        return (
          <div key={a.id} className="flex items-center gap-2 py-2 border-b border-line/50">
            <M.icon size={18} style={{ color: M.color }} />
            <div className="flex-1 min-w-0" onClick={() => app.openActivity(a.sport, { id: a.id })}>
              <div className="text-sm font-medium truncate">{a.title || `${M.label} · ${a.subtype}`}</div>
              <div className="text-xs text-mute">{[a.distanceKm != null && `${fmtNum(a.distanceKm, 2)} km`, a.durationSec != null && fmtDuration(a.durationSec)].filter(Boolean).join(' · ') || '—'}</div>
            </div>
            <IconButton label="Editar" onClick={() => app.openActivity(a.sport, { id: a.id })}><Pencil size={16} /></IconButton>
            <IconButton label="Excluir" onClick={async () => { if (confirm('Excluir esta atividade?')) { await remove('activities', a.id); toast('Atividade excluída'); } }}><Trash2 size={16} /></IconButton>
          </div>
        );
      })}

      <h3 className="font-semibold mt-5 mb-2">Registrar atividade neste dia</h3>
      <div className="grid grid-cols-3 gap-2">
        {d.templates.filter((t) => !t.archived).map((t) => (
          <Button key={t.id} size="sm" onClick={() => app.startWorkout(t.id, date)} icon={<Dumbbell size={14} />}>Treino {t.code}</Button>
        ))}
        {(['run', 'cardio', 'hyrox', 'crossfit', 'other'] as SportKind[]).map((k) => {
          const M = SPORT_META[k];
          return <Button key={k} size="sm" onClick={() => app.openActivity(k, { date })} icon={<M.icon size={14} />}>{M.label}</Button>;
        })}
      </div>

      <h3 className="font-semibold mt-5 mb-2">Alimentação</h3>
      {meals.length === 0 ? <p className="text-sm text-mute">Nenhuma refeição registrada.</p> : (
        <>
          <div className="text-sm mb-1 tabular">{fmtNum(food.kcal)} kcal · P {fmtNum(food.p)} g · C {fmtNum(food.c)} g · G {fmtNum(food.f)} g</div>
          {meals.map((m) => <div key={m.id} className="text-xs text-mute py-0.5">{m.time} · {m.name}: {m.items.map((i) => i.name).join(', ')}</div>)}
        </>
      )}
      <Button size="sm" className="mt-2" onClick={() => { onClose(); sessionStorage.setItem('nutritionDate', date); app.setTab('nutrition', 'diet'); }}>Abrir nutrição deste dia</Button>
      {water > 0 && <div className="text-sm mt-2">Água: {fmtNum(water / 1000, 2)} L</div>}

      {(body.length > 0 || gut || ck) && <h3 className="font-semibold mt-5 mb-2">Outros registros</h3>}
      {body.map((b) => <div key={b.id} className="text-sm">Medidas ({b.period}): {[b.weight != null && `${fmtNum(b.weight, 1)} kg`, b.abdomen != null && `abdômen ${fmtNum(b.abdomen, 1)} cm`, b.waist != null && `cintura ${fmtNum(b.waist, 1)} cm`].filter(Boolean).join(' · ')}</div>)}
      {gut && <div className="text-sm">Intestino: inchaço {gut.bloating}/10 · dor {gut.pain}/10{gut.bristol ? ` · Bristol ${gut.bristol}` : ''}</div>}
      {ck && <div className="text-sm">Check-in: sono {ck.sleepHours ?? '—'} h · disposição {ck.energy ?? '—'}/5</div>}
      <Button size="sm" className="mt-3" onClick={() => app.openCheckin(date)}>Check-in de recuperação</Button>
      <div className="h-4" />
      {planned.length === 0 && workouts.length + acts.length === 0 && meals.length === 0 && <Empty title="Dia livre" text="Use os botões acima para registrar atividades retroativas." />}
    </Sheet>
  );
}

