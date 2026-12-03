import type { LoadType, SetLog, Workout, WorkoutExercise } from '../db/types';

export const LOAD_TYPE_LABEL: Record<LoadType, string> = {
  per_dumbbell: 'kg por halter',
  total: 'kg total (barra + anilhas)',
  machine: 'kg da máquina',
  bodyweight: 'peso corporal + carga extra',
};
export const SET_TYPE_LABEL = { warmup: 'Aquecimento', work: 'Trabalho', drop: 'Drop set', failure: 'Falha' } as const;

const isNum = (n: unknown): n is number => typeof n === 'number' && isFinite(n);

/** Carga efetiva usada no volume. Peso corporal = peso do usuário + carga extra. */
export function effLoad(load: number | null, loadType: LoadType, bodyWeight: number | null): number | null {
  if (loadType === 'bodyweight') return bodyWeight != null ? bodyWeight + (load ?? 0) : load;
  return load;
}

/** Séries válidas para análise: concluídas, não aquecimento, com carga e reps. */
export function workingSets(ex: WorkoutExercise): SetLog[] {
  return ex.sets.filter((s) => s.done && s.type !== 'warmup' && isNum(s.reps) && s.reps > 0 && (isNum(s.load) || ex.loadType === 'bodyweight'));
}

/** Estimativa de 1RM (Epley). Só calculada até 12 repetições — sempre uma ESTIMATIVA. */
export function e1rm(load: number, reps: number): number | null {
  if (!(reps >= 1 && reps <= 12) || !(load > 0)) return null;
  return reps === 1 ? load : load * (1 + reps / 30);
}

export interface ExStats {
  volume: number;
  /** true quando nem todas as séries foram registradas (modo rápido) */
  partial: boolean;
  setsDone: number;
  topLoad: number | null;
  repsAtTop: number | null;
  bestE1rm: number | null;
  totalReps: number | null;
}

export function exerciseStats(ex: WorkoutExercise, bodyWeight: number | null = null): ExStats {
  if (ex.mode === 'quick') {
    const q = ex.quick;
    const load = effLoad(q.topLoad, ex.loadType, bodyWeight);
    const has = isNum(load) && isNum(q.reps) && q.reps > 0;
    return {
      volume: has ? load! * q.reps! : 0,
      partial: (q.setsDone ?? 0) > 1 || !has,
      setsDone: q.setsDone ?? 0,
      topLoad: isNum(q.topLoad) ? q.topLoad : null,
      repsAtTop: isNum(q.reps) ? q.reps : null,
      bestE1rm: has ? e1rm(load!, q.reps!) : null,
      totalReps: null, // não inventamos as reps das demais séries
    };
  }
  const ws = workingSets(ex);
  let volume = 0, top: number | null = null, repsAtTop: number | null = null, best: number | null = null, reps = 0;
  for (const s of ws) {
    const l = effLoad(s.load, ex.loadType, bodyWeight) ?? 0;
    volume += l * (s.reps ?? 0);
    reps += s.reps ?? 0;
    const raw = s.load ?? 0;
    if (top == null || raw > top || (raw === top && (s.reps ?? 0) > (repsAtTop ?? 0))) { top = raw; repsAtTop = s.reps; }
    const e = e1rm(l, s.reps ?? 0);
    if (e != null && (best == null || e > best)) best = e;
  }
  return { volume, partial: false, setsDone: ws.length, topLoad: top, repsAtTop, bestE1rm: best, totalReps: ws.length ? reps : null };
}

export function workoutStats(w: Workout) {
  let volume = 0, sets = 0, partial = false, exercisesDone = 0;
  for (const ex of w.exercises) {
    const s = exerciseStats(ex, w.bodyWeight);
    volume += s.volume;
    sets += s.setsDone;
    if (s.partial && s.setsDone > 0) partial = true;
    if (ex.done || s.setsDone > 0) exercisesDone++;
  }
  return { volume, sets, partial, exercisesDone };
}

/** Histórico de um exercício (mais recente primeiro) a partir dos treinos concluídos. */
export function exerciseHistory(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string) {
  return workouts
    .filter((w) => w.status === 'done' && w.id !== excludeWorkoutId)
    .sort((a, b) => (b.date + b.startedAt).localeCompare(a.date + a.startedAt))
    .flatMap((w) => w.exercises.filter((e) => e.exerciseId === exerciseId).map((e) => ({ workout: w, ex: e, stats: exerciseStats(e, w.bodyWeight) })))
    .filter((h) => h.stats.setsDone > 0 || h.stats.topLoad != null);
}

export interface Records { maxLoad: number | null; maxLoadReps: number | null; bestE1rm: number | null; bestVolume: number | null; date: string | null }
export function exerciseRecords(history: ReturnType<typeof exerciseHistory>): Records {
  const r: Records = { maxLoad: null, maxLoadReps: null, bestE1rm: null, bestVolume: null, date: null };
  for (const h of history) {
    const s = h.stats;
    if (s.topLoad != null && (r.maxLoad == null || s.topLoad > r.maxLoad || (s.topLoad === r.maxLoad && (s.repsAtTop ?? 0) > (r.maxLoadReps ?? 0)))) {
      r.maxLoad = s.topLoad; r.maxLoadReps = s.repsAtTop; r.date = h.workout.date;
    }
    if (s.bestE1rm != null && (r.bestE1rm == null || s.bestE1rm > r.bestE1rm)) r.bestE1rm = s.bestE1rm;
    if (!s.partial && s.volume > 0 && (r.bestVolume == null || s.volume > r.bestVolume)) r.bestVolume = s.volume;
  }
  return r;
}

export interface PR { exercise: string; kind: 'carga' | '1RM estimado' | 'volume'; value: number; previous: number | null }
/** Recordes pessoais batidos neste treino em relação a todo o histórico anterior. */
export function detectPRs(workout: Workout, allWorkouts: Workout[]): PR[] {
  const prs: PR[] = [];
  const before = allWorkouts.filter((w) => w.status === 'done' && w.id !== workout.id && (w.date < workout.date || (w.date === workout.date && w.startedAt < workout.startedAt)));
  for (const ex of workout.exercises) {
    const s = exerciseStats(ex, workout.bodyWeight);
    if (!s.setsDone && s.topLoad == null) continue;
    const prev = exerciseRecords(exerciseHistory(before, ex.exerciseId));
    const hadHistory = prev.maxLoad != null;
    if (!hadHistory) continue; // primeiro registro não é recorde
    if (s.topLoad != null && s.topLoad > (prev.maxLoad ?? 0)) prs.push({ exercise: ex.name, kind: 'carga', value: s.topLoad, previous: prev.maxLoad });
    else if (s.bestE1rm != null && prev.bestE1rm != null && s.bestE1rm > prev.bestE1rm + 0.01) prs.push({ exercise: ex.name, kind: '1RM estimado', value: s.bestE1rm, previous: prev.bestE1rm });
    if (!s.partial && s.volume > 0 && prev.bestVolume != null && s.volume > prev.bestVolume) prs.push({ exercise: ex.name, kind: 'volume', value: s.volume, previous: prev.bestVolume });
  }
  return prs;
}
