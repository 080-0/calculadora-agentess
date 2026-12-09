import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pause, CheckCircle2, Circle, Play, Check, Plus, Minus, History, Pencil, Repeat, ArrowUp, ArrowDown, Trash2, Info, Trophy, TrendingUp, X, Timer, Zap, ListChecks, Flag } from 'lucide-react';
import { db, save, remove } from '../../db/db';
import type { Workout, WorkoutExercise, SetLog, SetType, Exercise } from '../../db/types';
import { useApp } from '../../app-context';
import { Button, IconButton, Bar, Badge, NumInput, Field, Segmented, Sheet, cx, Card, Stat, Input } from '../../components/ui';
import { fmtDuration, fmtNum, today, fmtLongDate } from '../../lib/date';
import { exerciseHistory, exerciseRecords, exerciseStats, workoutStats, detectPRs, LOAD_TYPE_LABEL, SET_TYPE_LABEL } from '../../lib/strength';
import { suggestProgression, compareWithPrevious } from '../../lib/progression';
import { computeReadiness } from '../../lib/readiness';
import { buildExercise } from '../../lib/workout-builder';
import { beep, unlockAudio } from '../../lib/sound';
import ExerciseHistory from './ExerciseHistory';
import { ExerciseThumb, ExerciseViewer } from '../../components/exercise-visual';
import { ExerciseEditor, ExercisePicker } from './ExerciseEditor';
import { toast } from '../../components/toast';

const REST_OPTIONS = [60, 90, 120, 180];
const REST_KEY = 'hp-rest-end';

function elapsedSec(w: Workout, now: number) {
  const end = w.endedAt ?? now;
  const paused = w.pausedMs + (w.pausedAt ? now - w.pausedAt : 0);
  return Math.max(0, Math.round((end - w.startedAt - paused) / 1000));
}

export default function ActiveWorkout({ id, onClose }: { id: string; onClose: () => void }) {
  const app = useApp();
  const [w, setW] = useState<Workout | null>(null);
  const [now, setNow] = useState(Date.now());
  const [openIdx, setOpenIdx] = useState(0);
  const [restEnd, setRestEnd] = useState<number | null>(() => Number(localStorage.getItem(REST_KEY)) || null);
  const [restTotal, setRestTotal] = useState(90);
  const [historyFor, setHistoryFor] = useState<WorkoutExercise | null>(null);
  const [editEx, setEditEx] = useState<Exercise | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'replace'; idx: number } | null>(null);
  const [summary, setSummary] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef<Workout | null>(null);

  useEffect(() => { void db.workouts.get(id).then((x) => { if (x) { setW(x); latest.current = x; } else onClose(); }); }, [id, onClose]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  // salvamento automático (debounce) + garantia ao sair
  const persist = useCallback((next: Workout) => {
    latest.current = next;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void save<Workout>('workouts', next), 300);
  }, []);
  useEffect(() => () => { window.clearTimeout(saveTimer.current); if (latest.current) void save<Workout>('workouts', latest.current); }, []);
  useEffect(() => {
    const h = () => { if (document.visibilityState === 'hidden' && latest.current) void save<Workout>('workouts', latest.current); };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);

  const update = (fn: (w: Workout) => Workout) => setW((cur) => { if (!cur) return cur; const n = fn(cur); persist(n); return n; });
  const updateEx = (i: number, fn: (e: WorkoutExercise) => WorkoutExercise) => update((x) => ({ ...x, exercises: x.exercises.map((e, j) => (j === i ? fn(e) : e)) }));

  // temporizador de descanso
  const restLeft = restEnd ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0;
  const firedRef = useRef(false);
  useEffect(() => {
    if (restEnd && restLeft === 0 && !firedRef.current) { firedRef.current = true; beep(); toast('Descanso concluído — próxima série!', 'info'); setRestEnd(null); localStorage.removeItem(REST_KEY); }
  }, [restLeft, restEnd]);
  const startRest = (sec: number) => {
    unlockAudio(); firedRef.current = false;
    const end = Date.now() + sec * 1000;
    setRestEnd(end); setRestTotal(sec); localStorage.setItem(REST_KEY, String(end));
  };
  const stopRest = () => { setRestEnd(null); localStorage.removeItem(REST_KEY); };

  const ckToday = app.data.checkins.find((c) => c.date === today());
  const lowReadiness = computeReadiness(ckToday, app.data.checkins)?.level === 'baixa';

  const ctx = useMemo(() => {
    if (!w) return [];
    return w.exercises.map((e) => {
      const hist = exerciseHistory(app.data.workouts, e.exerciseId, w.id).filter((h) => h.workout.date <= w.date);
      const rec = exerciseRecords(hist);
      const sug = suggestProgression(hist.map((h) => h.ex), { sets: e.plannedSets, repMin: e.repMin, repMax: e.repMax }, { lowReadiness, loadType: e.loadType });
      return { hist, rec, sug, last: hist[0] };
    });
  }, [w?.exercises.map((e) => e.exerciseId).join(), app.data.workouts, lowReadiness, w?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!w) return null;
  const isDone = w.status === 'done';
  const elapsed = isDone ? w.durationSec : elapsedSec(w, now);
  const stats = workoutStats(w);
  const exDone = w.exercises.filter((e) => e.done).length;
  const paused = !!w.pausedAt;

  const togglePause = () => update((x) => x.pausedAt ? { ...x, pausedMs: x.pausedMs + (Date.now() - x.pausedAt), pausedAt: null } : { ...x, pausedAt: Date.now() });

  const completeSet = (i: number, si: number) => {
    const e = w.exercises[i];
    const s = e.sets[si];
    const willBeDone = !s.done;
    updateEx(i, (ex) => {
      const sets = ex.sets.map((x, k) => (k === si ? { ...x, done: willBeDone } : x));
      const allDone = sets.every((x) => x.done);
      return { ...ex, sets, done: allDone ? true : ex.done && willBeDone };
    });
    if (willBeDone) {
      if (s.type !== 'warmup') startRest(e.restSec || app.data.profile.defaultRestSec);
      const remaining = e.sets.filter((x, k) => k !== si && !x.done).length;
      if (remaining === 0 && i === openIdx && i < w.exercises.length - 1) setTimeout(() => setOpenIdx(i + 1), 400);
    }
  };

  const moveEx = (i: number, dir: -1 | 1) => update((x) => {
    const j = i + dir; if (j < 0 || j >= x.exercises.length) return x;
    const arr = [...x.exercises]; [arr[i], arr[j]] = [arr[j], arr[i]];
    setOpenIdx(j);
    return { ...x, exercises: arr };
  });

  const addOrReplace = (e: Exercise) => {
    if (!picker) return;
    if (picker.mode === 'add') {
      const ne = buildExercise(e, { sets: 3, repMin: 8, repMax: 12 }, app.data.workouts);
      update((x) => ({ ...x, exercises: [...x.exercises, ne] }));
      setOpenIdx(w.exercises.length);
      toast(`${e.name} adicionado`);
    } else {
      const old = w.exercises[picker.idx];
      const ne = buildExercise(e, { sets: old.plannedSets, repMin: old.repMin, repMax: old.repMax }, app.data.workouts);
      updateEx(picker.idx, () => ({ ...ne, substitutedFrom: old.name }));
      toast(`${old.name} → ${e.name}`);
    }
    setPicker(null);
  };

  const finish = async (extra: { notes: string; rpe: number | null; durationMin: number | null }) => {
    const ended = Date.now();
    const durationSec = extra.durationMin != null ? Math.round(extra.durationMin * 60) : elapsedSec(w, ended);
    const done: Workout = { ...w, status: 'done', endedAt: w.endedAt ?? ended, pausedAt: null, durationSec, notes: extra.notes, rpe: extra.rpe };
    window.clearTimeout(saveTimer.current);
    latest.current = null;
    await save<Workout>('workouts', done);
    stopRest();
    toast(isDone ? 'Alterações salvas' : 'Treino salvo no histórico 💪');
    onClose();
  };

  const discard = async () => {
    if (!confirm(isDone ? 'Excluir este treino do histórico?' : 'Descartar este treino em andamento?')) return;
    window.clearTimeout(saveTimer.current); latest.current = null;
    await remove('workouts', w.id); stopRest(); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-bg flex flex-col anim-sheet">
      {/* Cabeçalho */}
      <div className="pt-safe px-4 pb-3 border-b border-line/60">
        <div className="flex items-center gap-2">
          <IconButton label="Minimizar" onClick={onClose}><ChevronDown size={20} /></IconButton>
          <div className="flex-1 min-w-0 text-center">
            <div className="font-semibold truncate text-[15px]">{w.templateName}</div>
            <div className="text-xs text-mute">{w.date === today() ? 'Hoje' : fmtLongDate(w.date)}{isDone ? ' · editando registro salvo' : ''}</div>
          </div>
          {!isDone && <IconButton label={paused ? 'Continuar' : 'Pausar'} onClick={togglePause}>{paused ? <Play size={18} /> : <Pause size={18} />}</IconButton>}
        </div>
        <div className="flex items-end justify-between mt-2">
          <div className={cx('text-4xl font-bold tabular tracking-tight', paused && 'text-warn')}>{fmtDuration(elapsed)}</div>
          <div className="text-right text-sm text-mute tabular"><div>{exDone}/{w.exercises.length} exercícios</div><div>{stats.sets} séries · {fmtNum(stats.volume)} kg</div></div>
        </div>
        <div className="mt-2"><Bar value={exDone} max={w.exercises.length || 1} /></div>
      </div>

      {/* Lista de exercícios */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {w.exercises.length === 0 && <p className="text-center text-mute py-8">Adicione exercícios para começar.</p>}
        {w.exercises.map((e, i) => (
          <ExerciseCard key={e.exerciseId + i} e={e} idx={i} total={w.exercises.length} open={openIdx === i} onToggle={() => setOpenIdx(openIdx === i ? -1 : i)}
            ctx={ctx[i]} bodyWeight={w.bodyWeight}
            onChange={(fn) => updateEx(i, fn)} onCompleteSet={(si) => completeSet(i, si)}
            onHistory={() => setHistoryFor(e)}
            onEdit={() => { const ex = app.data.exercises.find((x) => x.id === e.exerciseId); if (ex) setEditEx(ex); else toast('Exercício não está mais na biblioteca', 'err'); }}
            onReplace={() => setPicker({ mode: 'replace', idx: i })}
            onMove={(dir) => moveEx(i, dir)}
            onRemove={() => { if (confirm(`Remover ${e.name} deste treino?`)) update((x) => ({ ...x, exercises: x.exercises.filter((_, j) => j !== i) })); }}
            onRest={startRest}
          />
        ))}
        <Button className="w-full" icon={<Plus size={18} />} onClick={() => setPicker({ mode: 'add' })}>Adicionar exercício extra</Button>
        <Button variant="danger" className="w-full" icon={<Trash2 size={16} />} onClick={discard}>{isDone ? 'Excluir treino' : 'Descartar treino'}</Button>
        <div className="h-24" />
      </div>

      {/* Rodapé: descanso + finalizar */}
      <div className="border-t border-line/60 px-4 pt-2 pb-safe bg-bg">
        {restEnd ? (
          <div className="flex items-center gap-3 mb-2 rounded-2xl bg-card p-3">
            <Timer className="text-accent" />
            <div className="flex-1">
              <div className="text-xs text-mute">Descanso</div>
              <div className="text-2xl font-bold tabular">{fmtDuration(restLeft)}</div>
              <Bar value={restTotal - restLeft} max={restTotal} />
            </div>
            <Button size="sm" onClick={() => setRestEnd((r) => { const n = (r ?? Date.now()) + 15000; localStorage.setItem(REST_KEY, String(n)); setRestTotal((t) => t + 15); return n; })}>+15s</Button>
            <Button size="sm" onClick={stopRest}>Pular</Button>
          </div>
        ) : (
          <div className="flex gap-2 mb-2">
            {REST_OPTIONS.map((s) => <Button key={s} size="sm" className="flex-1" onClick={() => startRest(s)} icon={<Timer size={14} />}>{s}s</Button>)}
          </div>
        )}
        <Button variant="primary" size="lg" icon={<Flag size={18} />} onClick={() => setSummary(true)}>{isDone ? 'Revisar e salvar' : 'Finalizar treino'}</Button>
      </div>

      {historyFor && <ExerciseHistory exerciseId={historyFor.exerciseId} name={historyFor.name} onClose={() => setHistoryFor(null)} />}
      {editEx && <ExerciseEditor exercise={editEx} onClose={() => setEditEx(null)} onSaved={(ex) => {
        // aplica nome/tipo de carga/descanso ao treino atual
        update((x) => ({ ...x, exercises: x.exercises.map((we) => we.exerciseId === ex.id ? { ...we, name: ex.name, muscleGroup: ex.muscleGroup, loadType: ex.loadType, restSec: ex.restSec } : we) }));
      }} />}
      {picker && <ExercisePicker title={picker.mode === 'add' ? 'Adicionar exercício' : 'Substituir exercício'} onPick={addOrReplace} onClose={() => setPicker(null)} />}
      {summary && <Summary w={w} elapsed={elapsed} onClose={() => setSummary(false)} onSave={finish} />}
    </div>
  );
}

type Ctx = { hist: ReturnType<typeof exerciseHistory>; rec: ReturnType<typeof exerciseRecords>; sug: ReturnType<typeof suggestProgression>; last?: ReturnType<typeof exerciseHistory>[number] };

function ExerciseCard(p: {
  e: WorkoutExercise; idx: number; total: number; open: boolean; onToggle: () => void; ctx: Ctx | undefined; bodyWeight: number | null;
  onChange: (fn: (e: WorkoutExercise) => WorkoutExercise) => void; onCompleteSet: (si: number) => void;
  onHistory: () => void; onEdit: () => void; onReplace: () => void; onMove: (d: -1 | 1) => void; onRemove: () => void; onRest: (s: number) => void;
}) {
  const { e, ctx } = p;
  const app = useApp();
  const [info, setInfo] = useState(false);
  const [cfg, setCfg] = useState(false);
  const [viewer, setViewer] = useState(false);
  const libEx = app.data.exercises.find((x) => x.id === e.exerciseId);
  const s = exerciseStats(e, p.bodyWeight);
  const setsDoneCount = e.mode === 'quick' ? (e.quick.setsDone ?? 0) : e.sets.filter((x) => x.done && x.type !== 'warmup').length;
  const last = ctx?.last;
  const lastTxt = last ? (last.ex.mode === 'quick' ? `${last.ex.quick.topLoad ?? '—'} kg × ${last.ex.quick.reps ?? '—'}` : last.ex.sets.filter((x) => x.done && x.type !== 'warmup').map((x) => `${x.load ?? 0}×${x.reps ?? 0}`).join(' · ')) : null;
  const lastLoad = last?.stats.topLoad ?? null;
  const sug = ctx?.sug;
  const sugColor = sug?.action === 'increase' ? 'var(--ok)' : sug?.action === 'reduce' ? 'var(--warn)' : 'var(--future)';
  const loadLabel = e.loadType === 'bodyweight' ? 'kg extra' : e.loadType === 'per_dumbbell' ? 'kg/halter' : 'kg';

  const setField = (si: number, patch: Partial<SetLog>) => p.onChange((x) => ({ ...x, sets: x.sets.map((st, k) => (k === si ? { ...st, ...patch } : st)) }));

  return (
    <div className={cx('rounded-2xl bg-card overflow-hidden transition', e.done && !p.open && 'opacity-70')}>
      <div role="button" tabIndex={0} className="w-full flex items-center gap-3 p-3 text-left cursor-pointer select-none" onClick={p.onToggle}
        onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); p.onToggle(); } }} aria-expanded={p.open}>
        <ExerciseThumb ex={libEx} name={e.name} group={e.muscleGroup} onClick={() => setViewer(true)} />
        <div className="flex-1 min-w-0">
          <div className="font-semibold leading-snug line-clamp-2">{e.name}</div>
          <div className="text-xs text-mute truncate tabular">{e.muscleGroup} · {e.plannedSets} × {e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`} · {setsDoneCount}/{e.plannedSets} séries</div>
          <div className="text-sm tabular mt-0.5 truncate">{lastLoad != null ? <span className="font-semibold text-accent">Última carga: {fmtNum(lastLoad, 1)} kg</span> : <span className="text-mute">Sem registros</span>}</div>
        </div>
        <button type="button" className="h-11 w-11 -mr-1 grid place-items-center shrink-0 rounded-full active:scale-90 transition" aria-label={e.done ? 'Desmarcar exercício concluído' : 'Marcar exercício como concluído'} aria-pressed={e.done}
          onClick={(ev) => { ev.stopPropagation(); p.onChange((x) => ({ ...x, done: !x.done })); }}>
          {e.done ? <CheckCircle2 size={28} className="text-accent" /> : <Circle size={28} className="text-line" />}
        </button>
      </div>

      {p.open && (
        <div className="px-4 pb-4 space-y-3">
          {e.substitutedFrom && <div className="text-xs text-mute">Substituiu: {e.substitutedFrom}</div>}
          {/* Info */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-card2 p-2"><div className="text-[10px] text-mute">Último</div><div className="text-xs font-semibold tabular truncate">{lastTxt ?? '—'}</div></div>
            <div className="rounded-xl bg-card2 p-2"><div className="text-[10px] text-mute">Maior carga</div><div className="text-xs font-semibold tabular">{ctx?.rec.maxLoad != null ? `${ctx.rec.maxLoad} kg × ${ctx.rec.maxLoadReps}` : '—'}</div></div>
            <div className="rounded-xl bg-card2 p-2"><div className="text-[10px] text-mute">Recorde (1RM est.)</div><div className="text-xs font-semibold tabular">{ctx?.rec.bestE1rm != null ? `${fmtNum(ctx.rec.bestE1rm, 1)} kg` : '—'}</div></div>
          </div>
          {sug && (
            <div className="rounded-xl p-3 text-sm" style={{ background: `color-mix(in srgb, ${sugColor} 12%, transparent)` }}>
              <div className="flex items-center gap-2 font-semibold" style={{ color: sugColor }}><TrendingUp size={16} />{sug.title}</div>
              <div className="text-xs text-mute mt-0.5">{sug.detail}</div>
              {sug.notes.map((n) => <div key={n} className="text-xs text-mute mt-0.5">• {n}</div>)}
              {sug.nextLoad != null && sug.action !== 'none' && e.mode === 'detailed' && !e.sets.some((x) => x.done) && (
                <Button size="sm" className="mt-2" onClick={() => p.onChange((x) => ({ ...x, sets: x.sets.map((st) => (st.type === 'warmup' ? st : { ...st, load: sug.nextLoad! })) }))}>Aplicar {sug.nextLoad} kg nas séries</Button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Segmented value={e.mode} onChange={(m) => p.onChange((x) => ({ ...x, mode: m }))} options={[{ value: 'detailed', label: <span className="flex items-center gap-1"><ListChecks size={14} />Detalhado</span> }, { value: 'quick', label: <span className="flex items-center gap-1"><Zap size={14} />Rápido</span> }]} className="flex-1" />
            <IconButton label="Instruções" onClick={() => setInfo(!info)}><Info size={16} /></IconButton>
          </div>
          {info && (
            <div className="rounded-xl bg-card2 p-3 text-sm space-y-2">
              <button type="button" className="text-xs font-semibold text-accent" onClick={() => setViewer(true)}>Ver imagem ampliada</button>
              <p>{libEx?.instructions || 'Sem instruções cadastradas.'}</p>
              <p className="text-xs text-mute">Carga: {LOAD_TYPE_LABEL[e.loadType]} · Descanso: {e.restSec}s</p>
            </div>
          )}

          {e.mode === 'detailed' ? (
            <div>
              <div className="grid grid-cols-[28px_1fr_1fr_56px_44px] gap-2 text-[10px] uppercase text-mute font-semibold px-1 mb-1">
                <span>Série</span><span>{loadLabel}</span><span>Reps</span><span>RIR</span><span />
              </div>
              {e.sets.map((st, si) => (
                <div key={si} className={cx('mb-2 rounded-xl', st.done && 'bg-accent/10')}>
                  <div className="grid grid-cols-[28px_1fr_1fr_56px_44px] gap-2 items-center">
                    <button className="text-sm font-bold text-center tabular" title="Tipo de série" onClick={() => {
                      const order: SetType[] = ['work', 'warmup', 'drop', 'failure'];
                      setField(si, { type: order[(order.indexOf(st.type) + 1) % order.length] });
                    }}>{st.type === 'warmup' ? 'A' : st.type === 'drop' ? 'D' : st.type === 'failure' ? 'F' : si + 1 - e.sets.slice(0, si).filter((x) => x.type === 'warmup').length}</button>
                    <NumInput value={st.load} onChange={(v) => setField(si, { load: v })} min={0} max={1000} className="!py-2.5 text-center" placeholder="kg" />
                    <NumInput value={st.reps} onChange={(v) => setField(si, { reps: v })} min={0} max={200} decimals={false} className="!py-2.5 text-center" placeholder="reps" />
                    <NumInput value={st.rir} onChange={(v) => setField(si, { rir: v })} min={0} max={10} decimals={false} className="!py-2.5 text-center !px-1" placeholder="—" />
                    <button onClick={() => p.onCompleteSet(si)} aria-label={st.done ? 'Desmarcar série' : 'Concluir série'}
                      className={cx('h-11 w-11 rounded-xl grid place-items-center transition active:scale-90', st.done ? 'bg-accent text-accentfg' : 'bg-card2 text-mute')}><Check size={20} strokeWidth={3} /></button>
                  </div>
                  {st.type !== 'work' && <div className="text-[10px] text-mute pl-9 -mt-1 pb-1">{SET_TYPE_LABEL[st.type]}</div>}
                </div>
              ))}
              <div className="text-[11px] text-mute mb-2">Toque no número da série para alternar o tipo: trabalho → aquecimento (A) → drop set (D) → falha (F).</div>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1" icon={<Plus size={14} />} onClick={() => p.onChange((x) => ({ ...x, sets: [...x.sets, { ...(x.sets[x.sets.length - 1] ?? { load: null, reps: null, rir: null, type: 'work' }), done: false }], done: false }))}>Série</Button>
                <Button size="sm" className="flex-1" icon={<Minus size={14} />} disabled={!e.sets.length} onClick={() => p.onChange((x) => ({ ...x, sets: x.sets.slice(0, -1) }))}>Série</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label={`Maior carga (${loadLabel})`}><NumInput value={e.quick.topLoad} onChange={(v) => p.onChange((x) => ({ ...x, quick: { ...x.quick, topLoad: v } }))} min={0} max={1000} /></Field>
                <Field label="Reps nessa carga"><NumInput value={e.quick.reps} onChange={(v) => p.onChange((x) => ({ ...x, quick: { ...x.quick, reps: v } }))} min={0} max={200} decimals={false} /></Field>
                <Field label="Séries concluídas"><NumInput value={e.quick.setsDone} onChange={(v) => p.onChange((x) => ({ ...x, quick: { ...x.quick, setsDone: v } }))} min={0} max={30} decimals={false} /></Field>
                <Field label="Percepção de esforço (1–10)"><NumInput value={e.quick.rpe} onChange={(v) => p.onChange((x) => ({ ...x, quick: { ...x.quick, rpe: v } }))} min={1} max={10} /></Field>
              </div>
              <p className="text-[11px] text-mute">No modo rápido o volume considera apenas a série informada — as demais séries não são estimadas.</p>
            </div>
          )}

          <div className="text-xs text-mute tabular">Volume: {fmtNum(s.volume)} kg{s.partial && s.volume ? ' (parcial)' : ''}{s.bestE1rm ? ` · 1RM est. ${fmtNum(s.bestE1rm, 1)} kg` : ''}</div>
          <Input placeholder="Observações do exercício" value={e.notes} onChange={(x) => p.onChange((ex) => ({ ...ex, notes: x.target.value }))} />

          <div className="flex gap-1.5 flex-wrap">
            <IconButton label="Histórico" onClick={p.onHistory}><History size={16} /></IconButton>
            <IconButton label="Editar exercício" onClick={p.onEdit}><Pencil size={16} /></IconButton>
            <IconButton label="Substituir exercício" onClick={p.onReplace}><Repeat size={16} /></IconButton>
            <IconButton label="Mover para cima" onClick={() => p.onMove(-1)} disabled={p.idx === 0}><ArrowUp size={16} /></IconButton>
            <IconButton label="Mover para baixo" onClick={() => p.onMove(1)} disabled={p.idx === p.total - 1}><ArrowDown size={16} /></IconButton>
            <IconButton label="Configurar séries e descanso" onClick={() => setCfg(!cfg)}><Timer size={16} /></IconButton>
            <IconButton label="Remover do treino" onClick={p.onRemove}><X size={16} /></IconButton>
          </div>
          {cfg && (
            <div className="grid grid-cols-4 gap-2">
              <Field label="Séries"><NumInput value={e.plannedSets} decimals={false} min={1} max={20} onChange={(v) => v && p.onChange((x) => ({ ...x, plannedSets: v }))} /></Field>
              <Field label="Reps mín."><NumInput value={e.repMin} decimals={false} min={1} max={100} onChange={(v) => v && p.onChange((x) => ({ ...x, repMin: v }))} /></Field>
              <Field label="Reps máx."><NumInput value={e.repMax} decimals={false} min={1} max={100} onChange={(v) => v && p.onChange((x) => ({ ...x, repMax: v }))} /></Field>
              <Field label="Desc. (s)"><NumInput value={e.restSec} decimals={false} min={0} max={600} onChange={(v) => v != null && p.onChange((x) => ({ ...x, restSec: v }))} /></Field>
            </div>
          )}
          <Button variant={e.done ? 'secondary' : 'primary'} className="w-full" icon={<Check size={18} />} onClick={() => p.onChange((x) => ({ ...x, done: !x.done }))}>
            {e.done ? 'Exercício concluído (desfazer)' : 'Concluir exercício'}
          </Button>
        </div>
      )}
      {viewer && <ExerciseViewer exerciseId={libEx?.id} name={e.name} group={e.muscleGroup} onClose={() => setViewer(false)} onHistory={p.onHistory} />}
    </div>
  );
}

function Summary({ w, elapsed, onClose, onSave }: { w: Workout; elapsed: number; onClose: () => void; onSave: (x: { notes: string; rpe: number | null; durationMin: number | null }) => void }) {
  const app = useApp();
  const [notes, setNotes] = useState(w.notes);
  const [rpe, setRpe] = useState<number | null>(w.rpe);
  const retro = w.date !== today() || w.status === 'done';
  const [durMin, setDurMin] = useState<number | null>(retro ? Math.round((w.durationSec || elapsed) / 60) : null);
  const s = workoutStats(w);
  const prs = detectPRs({ ...w, status: 'done' }, app.data.workouts);
  const prev = app.data.workouts.filter((x) => x.status === 'done' && x.id !== w.id && x.templateId && x.templateId === w.templateId && x.date <= w.date).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)[0];
  const ps = prev ? workoutStats(prev) : null;
  return (
    <Sheet open onClose={onClose} title="Resumo do treino" footer={<Button variant="primary" size="lg" icon={<Check size={18} />} onClick={() => onSave({ notes, rpe, durationMin: durMin })}>Salvar treino</Button>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Card className="!bg-card2"><Stat label="Duração" value={fmtDuration(durMin != null ? durMin * 60 : elapsed, false)} /></Card>
          <Card className="!bg-card2"><Stat label="Exercícios" value={`${s.exercisesDone}/${w.exercises.length}`} /></Card>
          <Card className="!bg-card2"><Stat label="Séries" value={s.sets} /></Card>
          <Card className="!bg-card2"><Stat label="Volume" value={fmtNum(s.volume)} unit="kg" sub={s.partial ? 'inclui registros parciais (modo rápido)' : undefined} /></Card>
        </div>
        {prs.length > 0 && (
          <Card className="!bg-card2">
            <div className="flex items-center gap-2 font-semibold mb-1"><Trophy size={16} className="text-warn" />Recordes pessoais</div>
            {prs.map((p, i) => <div key={i} className="text-sm">{p.exercise}: <b>{fmtNum(p.value, 1)} kg</b> {p.kind === 'volume' ? 'de volume' : `(${p.kind})`} <span className="text-mute">antes {fmtNum(p.previous, 1)}</span></div>)}
          </Card>
        )}
        {ps && prev && (
          <Card className="!bg-card2">
            <div className="font-semibold mb-1">Comparação com o treino anterior ({prev.date.split('-').reverse().join('/')})</div>
            <div className="text-sm tabular">Volume: {fmtNum(ps.volume)} → {fmtNum(s.volume)} kg {ps.volume > 0 && !s.partial && !ps.partial ? <Badge color={s.volume >= ps.volume ? 'var(--ok)' : 'var(--warn)'}>{s.volume >= ps.volume ? '+' : ''}{fmtNum(((s.volume - ps.volume) / ps.volume) * 100)}%</Badge> : null}</div>
            <div className="text-sm tabular">Séries: {ps.sets} → {s.sets} · Duração: {fmtDuration(prev.durationSec, false)} → {fmtDuration(durMin != null ? durMin * 60 : elapsed, false)}</div>
            {w.exercises.map((e) => {
              const pe = prev.exercises.find((x) => x.exerciseId === e.exerciseId);
              const c = compareWithPrevious(e, pe);
              if (!c || c.loadDelta == null) return null;
              return <div key={e.exerciseId} className="text-xs text-mute">{e.name}: {c.loadDelta === 0 ? `mesma carga${c.repsDelta ? ` (${c.repsDelta > 0 ? '+' : ''}${c.repsDelta} reps)` : ''}` : `${c.loadDelta > 0 ? '+' : ''}${fmtNum(c.loadDelta, 1)} kg`}</div>;
            })}
          </Card>
        )}
        {retro && <Field label="Duração (minutos)" hint="Ajuste para registros retroativos ou editados."><NumInput value={durMin} onChange={setDurMin} min={0} max={600} decimals={false} /></Field>}
        <Field label="Esforço geral do treino (1–10)"><NumInput value={rpe} onChange={setRpe} min={1} max={10} /></Field>
        <Field label="Observações"><textarea className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Como foi o treino? Dores, energia, execução…" /></Field>
      </div>
    </Sheet>
  );
}
