import type { Exercise, Profile, Template, Workout, WorkoutExercise, BodyLog, SetLog } from '../db/types';
import { uid } from '../db/db';
import { daysBetween } from './date';
import { exerciseHistory } from './strength';

export function adaptationActive(p: Profile, date: string) {
  return !!p.adaptationStart && daysBetween(p.adaptationStart, date) >= 0 && daysBetween(p.adaptationStart, date) < p.adaptationWeeks * 7;
}

/** Cria a estrutura de um exercício no treino, pré-preenchendo com o último registro. */
export function buildExercise(ex: Exercise, cfg: { sets: number; repMin: number; repMax: number; restSec?: number }, history: Workout[]): WorkoutExercise {
  const last = exerciseHistory(history, ex.id)[0]?.ex;
  let sets: SetLog[];
  if (last?.mode === 'detailed' && last.sets.length) {
    const work = last.sets.filter((s) => s.type !== 'warmup');
    sets = Array.from({ length: cfg.sets }, (_, i) => {
      const src = work[Math.min(i, work.length - 1)];
      return { load: src?.load ?? null, reps: src?.reps ?? null, rir: src?.rir ?? null, type: 'work', done: false };
    });
  } else if (last?.mode === 'quick') {
    sets = Array.from({ length: cfg.sets }, () => ({ load: last.quick.topLoad, reps: last.quick.reps, rir: null, type: 'work', done: false }));
  } else {
    sets = Array.from({ length: cfg.sets }, () => ({ load: null, reps: null, rir: null, type: 'work', done: false }));
  }
  return {
    exerciseId: ex.id, name: ex.name, muscleGroup: ex.muscleGroup, loadType: ex.loadType,
    plannedSets: cfg.sets, repMin: cfg.repMin, repMax: cfg.repMax, restSec: cfg.restSec ?? ex.restSec,
    mode: last?.mode ?? 'detailed', sets,
    quick: { topLoad: last?.mode === 'quick' ? last.quick.topLoad : (last ? Math.max(...last.sets.filter((s) => s.done && s.type !== 'warmup').map((s) => s.load ?? 0), 0) || null : null), reps: null, setsDone: null, rpe: null },
    done: false, notes: '',
  };
}

export function buildWorkout(o: { template: Template | null; exercises: Exercise[]; history: Workout[]; profile: Profile; body: BodyLog[]; date: string }): Omit<Workout, 'id' | 'createdAt' | 'updatedAt' | 'sync'> & { id: string } {
  const adapt = adaptationActive(o.profile, o.date);
  const exs = (o.template?.items ?? []).map((it) => {
    const ex = o.exercises.find((e) => e.id === it.exerciseId);
    if (!ex) return null;
    return buildExercise(ex, { ...it, sets: adapt ? Math.min(2, it.sets) : it.sets }, o.history);
  }).filter(Boolean) as WorkoutExercise[];
  const bw = [...o.body].filter((b) => b.weight != null && b.date <= o.date).sort((a, b) => a.date.localeCompare(b.date)).pop()?.weight ?? o.profile.startWeight;
  return {
    id: uid(), date: o.date, templateId: o.template?.id ?? null,
    templateName: o.template ? `Treino ${o.template.code} — ${o.template.name}` : 'Treino livre',
    status: 'in_progress', startedAt: Date.now(), endedAt: null, pausedAt: null, pausedMs: 0, durationSec: 0,
    bodyWeight: bw, exercises: exs, notes: adapt ? 'Fase de adaptação: 2 séries de trabalho por exercício.' : '', rpe: null,
  };
}
