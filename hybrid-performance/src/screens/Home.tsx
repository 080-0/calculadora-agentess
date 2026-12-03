import { useEffect, useState } from 'react';
import { Play, Check, HeartPulse, Droplets, Flame, Timer, Footprints, Dumbbell, Scale as ScaleIcon, ChevronRight, Plus } from 'lucide-react';
import { useApp } from '../app-context';
import { Card, SectionTitle, Button, Stat, Bar, Ring, Badge, cx } from '../components/ui';
import { today, weekDates, greeting, fmtLongDate, WEEKDAYS_SHORT, fmtNum, fmtDuration, parseISO, nowTime } from '../lib/date';
import { plannedForDate, doneForDate, dayStatus, matchPlan, STATUS_COLOR, STATUS_LABEL, type PlannedItem } from '../lib/plan';
import { SPORT_META, activityCalories, workoutCalories } from '../lib/sports';
import { sumLogs } from '../lib/nutrition';
import { workoutStats } from '../lib/strength';
import { computeReadiness } from '../lib/readiness';
import { currentWeight } from '../lib/data';
import { save } from '../db/db';
import type { WaterLog } from '../db/types';
import { toast } from '../components/toast';

export default function Home() {
  const app = useApp();
  const d = app.data;
  const t = today();
  const week = weekDates(t);
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(i); }, []);

  const inProgress = d.workouts.find((w) => w.status === 'in_progress');
  const plannedToday = plannedForDate(t, d.slots, d.overrides);
  const doneToday = doneForDate(t, d.workouts, d.activities);
  const matchedToday = matchPlan(plannedToday, doneToday);

  // semana
  const inWeek = <X extends { date: string }>(xs: X[]) => xs.filter((x) => x.date >= week[0] && x.date <= week[6]);
  const wWorkouts = inWeek(d.workouts).filter((w) => w.status === 'done');
  const wActs = inWeek(d.activities);
  const runs = wActs.filter((a) => a.sport === 'run');
  const cardio = wActs.filter((a) => a.sport !== 'run');
  const runKm = runs.reduce((s, a) => s + (a.distanceKm ?? 0), 0);
  const volume = wWorkouts.reduce((s, w) => s + workoutStats(w).volume, 0);
  const weight = currentWeight(d);
  const activeSec = wWorkouts.reduce((s, w) => s + w.durationSec, 0) + wActs.reduce((s, a) => s + (a.durationSec ?? 0), 0);
  let burned = 0, anyEstimated = wWorkouts.length > 0;
  for (const a of wActs) { const c = activityCalories(a, weight); burned += c.kcal; anyEstimated ||= c.estimated; }
  burned += wWorkouts.reduce((s, w) => s + workoutCalories(w, weight), 0);

  // nutrição de hoje
  const logsToday = d.mealLogs.filter((l) => l.date === t);
  const eaten = sumLogs(logsToday);
  const kcalTarget = d.profile.kcalByWeekday[parseISO(t).getDay()];
  const waterToday = d.water.filter((w) => w.date === t).reduce((s, w) => s + w.ml, 0);
  const proteinLeft = Math.max(0, d.profile.proteinTarget - eaten.p);

  // metas semanais
  const elapsed = week.filter((x) => x <= t);
  const proteinDays = elapsed.filter((day) => sumLogs(d.mealLogs.filter((l) => l.date === day)).p >= d.profile.proteinTarget).length;
  const waterDays = elapsed.filter((day) => d.water.filter((w) => w.date === day).reduce((s, w) => s + w.ml, 0) >= d.profile.waterTargetMl).length;

  // recuperação
  const ck = d.checkins.find((c) => c.date === t);
  const readiness = computeReadiness(ck, d.checkins);

  // medidas
  const abd = d.body.filter((b) => b.abdomen != null);
  const abdFirst = abd[0]?.abdomen, abdLast = abd[abd.length - 1]?.abdomen;

  const addWater = async (ml: number) => {
    await save<WaterLog>('water', { date: t, ml, time: nowTime() });
    toast(`+${ml} ml de água`);
  };

  const startPlanned = (p: PlannedItem) => {
    if (p.kind === 'strength') void app.startWorkout(p.templateId);
    else if (p.kind !== 'rest') app.openActivity(p.kind, { subtype: /long/i.test(p.label) ? 'Longão' : undefined });
  };

  return (
    <div className="space-y-3">
      <div className="pt-1 anim-in">
        <div className="text-2xl font-bold tracking-tight">{greeting()}{d.profile.name ? `, ${d.profile.name.split(' ')[0]}` : ''}</div>
        <div className="text-mute">{fmtLongDate(t)}</div>
      </div>

      {inProgress && (
        <Card className="!bg-accent text-accentfg" onClick={() => app.openWorkout(inProgress.id)}>
          <div className="flex items-center gap-3">
            <Timer />
            <div className="flex-1"><div className="font-bold">Treino em andamento</div><div className="text-sm opacity-80">{inProgress.templateName}</div></div>
            <span className="font-semibold">Retomar</span><ChevronRight />
          </div>
        </Card>
      )}

      {/* Calendário semanal compacto */}
      <Card className="!p-3">
        <div className="grid grid-cols-7 gap-1">
          {week.map((day, i) => {
            const planned = plannedForDate(day, d.slots, d.overrides);
            const done = doneForDate(day, d.workouts, d.activities);
            const st = dayStatus(day, planned, done, t);
            const kinds = [...new Set([...planned.filter((p) => !p.optional).map((p) => p.kind), ...done.map((x) => x.kind)])].slice(0, 3);
            return (
              <button key={day} onClick={() => app.openDay(day)} className={cx('flex flex-col items-center gap-1 rounded-xl py-2', day === t && 'bg-card2')} aria-label={`${day}: ${STATUS_LABEL[st]}`}>
                <span className="text-[11px] text-mute font-medium">{WEEKDAYS_SHORT[(i + 1) % 7]}</span>
                <span className="h-8 w-8 rounded-full grid place-items-center text-sm font-bold tabular" style={{ background: `color-mix(in srgb, ${STATUS_COLOR[st]} 22%, transparent)`, color: STATUS_COLOR[st], border: day === t ? `2px solid ${STATUS_COLOR[st]}` : undefined }}>
                  {parseISO(day).getDate()}
                </span>
                <span className="flex gap-0.5 h-1.5">
                  {kinds.map((k) => <span key={k} className="w-1.5 h-1.5 rounded-full" style={{ background: SPORT_META[k].color }} title={SPORT_META[k].label} />)}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center mt-2 text-[10px] text-mute">
          {(['done', 'partial', 'missed', 'rest', 'future'] as const).map((s) => <span key={s} className="flex items-center gap-1"><i className="w-2 h-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}</span>)}
        </div>
      </Card>

      {/* Treino de hoje */}
      <SectionTitle>Hoje</SectionTitle>
      {plannedToday.length === 0 ? (
        <Card><div className="flex items-center gap-3"><div className="flex-1"><div className="font-semibold">Dia de descanso</div><div className="text-sm text-mute">Recuperação também é treino.</div></div>
          <Button size="sm" onClick={() => app.openDay(t)} icon={<Plus size={16} />}>Registrar</Button></div></Card>
      ) : plannedToday.map((p, i) => {
        const M = SPORT_META[p.kind];
        const done = matchedToday[i];
        return (
          <Card key={p.slotId + i}>
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl grid place-items-center" style={{ background: `color-mix(in srgb, ${M.color} 18%, transparent)`, color: M.color }}><M.icon size={22} /></div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">{p.label}</div>
                <div className="text-sm text-mute">{p.time || p.period || 'Horário livre'}{p.optional ? ' · opcional' : ''}{p.movedFrom ? ' · reprogramado' : ''}</div>
              </div>
              {done ? <Badge color="var(--ok)"><Check size={12} /> Feito</Badge> : (
                <Button variant="primary" size="sm" onClick={() => startPlanned(p)} icon={<Play size={14} fill="currentColor" />}>Iniciar</Button>
              )}
            </div>
          </Card>
        );
      })}

      {/* Recuperação */}
      <Card onClick={() => app.openCheckin()}>
        <div className="flex items-center gap-3">
          {readiness ? (
            <Ring value={readiness.score} max={100} size={56} color={readiness.level === 'boa' ? 'var(--ok)' : readiness.level === 'moderada' ? 'var(--warn)' : 'var(--bad)'}>
              <span className="text-sm font-bold tabular">{readiness.score}</span>
            </Ring>
          ) : <div className="h-14 w-14 rounded-full bg-card2 grid place-items-center text-mute"><HeartPulse /></div>}
          <div className="flex-1 min-w-0">
            <div className="font-semibold">{readiness ? readiness.label : 'Check-in de recuperação'}</div>
            <div className="text-xs text-mute">{readiness ? (readiness.factors[0] ?? 'Estimativa baseada nos seus registros — não é avaliação médica.') : 'Sono, disposição, dor e estresse em poucos segundos.'}</div>
          </div>
          <ChevronRight className="text-mute" />
        </div>
      </Card>

      {/* Nutrição de hoje */}
      <Card onClick={() => app.setTab('nutrition')}>
        <div className="flex items-center gap-4">
          <Ring value={eaten.kcal} max={kcalTarget} size={72}>
            <div><div className="text-sm font-bold tabular leading-none">{fmtNum(eaten.kcal)}</div><div className="text-[9px] text-mute">/{fmtNum(kcalTarget)}</div></div>
          </Ring>
          <div className="flex-1 space-y-2">
            <div>
              <div className="flex justify-between text-sm"><span className="font-medium">Proteína</span><span className="tabular text-mute">{fmtNum(eaten.p)} / {d.profile.proteinTarget} g</span></div>
              <Bar value={eaten.p} max={d.profile.proteinTarget} />
            </div>
            <div className="text-xs text-mute">
              {logsToday.length === 0 ? 'Nenhuma refeição registrada hoje.' : proteinLeft > 0 ? `Você consumiu ${fmtNum(eaten.p)} g de proteína até agora. Faltam ${fmtNum(proteinLeft)} g para sua meta diária.` : 'Meta de proteína atingida hoje.'}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-3">
          <Droplets className="text-future" />
          <div className="flex-1">
            <div className="flex justify-between text-sm"><span className="font-medium">Hidratação</span><span className="tabular text-mute">{fmtNum(waterToday / 1000, 2)} / {fmtNum(d.profile.waterTargetMl / 1000, 1)} L</span></div>
            <Bar value={waterToday} max={d.profile.waterTargetMl} color="var(--future)" />
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          {[250, 500, 750].map((ml) => <Button key={ml} size="sm" className="flex-1" onClick={() => addWater(ml)}>+{ml} ml</Button>)}
        </div>
      </Card>

      {/* Metas da semana */}
      <SectionTitle>Metas da semana</SectionTitle>
      <Card className="space-y-3">
        {[
          { label: 'Musculação', v: wWorkouts.length, m: d.profile.weeklyTargets.strength, c: SPORT_META.strength.color },
          { label: 'Corrida', v: runs.length, m: d.profile.weeklyTargets.run, c: SPORT_META.run.color },
          { label: 'Cardio adicional', v: cardio.length, m: d.profile.weeklyTargets.cardio, c: SPORT_META.cardio.color },
          { label: 'Meta de proteína (dias)', v: proteinDays, m: elapsed.length, c: 'var(--accent)' },
          { label: 'Meta de hidratação (dias)', v: waterDays, m: elapsed.length, c: 'var(--future)' },
        ].map((g) => (
          <div key={g.label}>
            <div className="flex justify-between text-sm mb-1"><span>{g.label}</span><span className="tabular font-semibold">{g.v}/{g.m}</span></div>
            <Bar value={g.v} max={g.m} color={g.c} />
          </div>
        ))}
      </Card>

      <SectionTitle>Resumo da semana</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Card><Footprints size={18} className="mb-1" style={{ color: SPORT_META.run.color }} /><Stat label="Corrida" value={fmtNum(runKm, 1)} unit="km" /></Card>
        <Card><Dumbbell size={18} className="mb-1" style={{ color: SPORT_META.strength.color }} /><Stat label="Volume musculação" value={fmtNum(volume / 1000, 1)} unit="t" sub={`${fmtNum(volume)} kg`} /></Card>
        <Card><Timer size={18} className="mb-1 text-mute" /><Stat label="Tempo ativo" value={fmtDuration(activeSec, false)} /></Card>
        <Card><Flame size={18} className="mb-1 text-bad" /><Stat label="Gasto em exercícios" value={fmtNum(burned)} unit="kcal" sub={anyEstimated ? 'estimativa' : 'dos registros'} /></Card>
        <Card onClick={() => app.setTab('evolution', 'body')}><ScaleIcon size={18} className="mb-1 text-mute" /><Stat label="Peso atual" value={fmtNum(weight, 1)} unit="kg" sub={d.body.some((b) => b.weight != null) ? 'último registro' : 'peso inicial do perfil'} /></Card>
        <Card onClick={() => app.setTab('evolution', 'body')}><Stat label="Abdômen" value={abdLast != null ? fmtNum(abdLast, 1) : '—'} unit={abdLast != null ? 'cm' : undefined}
          sub={abdFirst != null && abdLast != null && abd.length > 1 ? `${abdLast - abdFirst > 0 ? '+' : ''}${fmtNum(abdLast - abdFirst, 1)} cm desde o início` : 'registre em Evolução'} /></Card>
      </div>
      <div className="h-2" />
      <p className="text-center text-[11px] text-mute">Atualizado às {nowTime()}</p>
    </div>
  );
}
