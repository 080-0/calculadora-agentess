import { describe, it, expect } from 'vitest';
import { suggestProgression, loadIncrement } from '../lib/progression';
import { exerciseStats, e1rm, detectPRs } from '../lib/strength';
import type { WorkoutExercise, Workout, SetLog } from '../db/types';

const set = (load: number, reps: number, rir: number | null = 2, type: SetLog['type'] = 'work'): SetLog => ({ load, reps, rir, type, done: true });
const ex = (sets: SetLog[], extra: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  exerciseId: 'sup', name: 'Supino inclinado', muscleGroup: 'Peito', loadType: 'per_dumbbell', plannedSets: 3, repMin: 8, repMax: 12, restSec: 90,
  mode: 'detailed', sets, quick: { topLoad: null, reps: null, setsDone: null, rpe: null }, done: true, notes: '', ...extra,
});
const target = { sets: 3, repMin: 8, repMax: 12 };

describe('dupla progressão', () => {
  it('sugere aumento quando todas as séries atingem o topo da faixa', () => {
    const s = suggestProgression([ex([set(20, 12), set(20, 12), set(20, 12)])], target);
    expect(s.action).toBe('increase');
    expect(s.nextLoad).toBe(22);
  });
  it('sugere manter quando as reps ainda estão dentro da faixa', () => {
    const s = suggestProgression([ex([set(20, 10), set(20, 9), set(20, 8)])], target);
    expect(s.action).toBe('maintain');
    expect(s.nextLoad).toBe(20);
  });
  it('não aumenta se o topo foi atingido em falha (RIR 0)', () => {
    const s = suggestProgression([ex([set(20, 12, 0), set(20, 12, 0), set(20, 12, 0)])], target);
    expect(s.action).toBe('maintain');
  });
  it('sugere redução quando as reps ficam bem abaixo da faixa chegando à falha', () => {
    const s = suggestProgression([ex([set(30, 6, 0, 'failure'), set(30, 5, 0, 'failure'), set(30, 5, 0)])], target);
    expect(s.action).toBe('reduce');
    expect(s.nextLoad!).toBeLessThan(30);
  });
  it('ignora séries de aquecimento', () => {
    const s = suggestProgression([ex([set(10, 15, null, 'warmup'), set(20, 12), set(20, 12), set(20, 12)])], target);
    expect(s.action).toBe('increase');
  });
  it('modo rápido usa apenas os dados informados', () => {
    const q = ex([], { mode: 'quick', quick: { topLoad: 20, reps: 12, setsDone: 3, rpe: 8 } });
    const s = suggestProgression([q], target);
    expect(s.action).toBe('increase');
    expect(s.notes.join()).toMatch(/modo rápido/);
  });
  it('detecta estagnação em 3 sessões', () => {
    const h = [ex([set(20, 10), set(20, 9), set(20, 8)]), ex([set(20, 10), set(20, 9), set(20, 8)]), ex([set(20, 10), set(20, 10), set(20, 9)])];
    expect(suggestProgression(h, target).stagnation).toBe(true);
  });
  it('sem histórico retorna orientação inicial', () => {
    expect(suggestProgression([], target).action).toBe('none');
  });
  it('incrementos pequenos por tipo de carga', () => {
    expect(loadIncrement('per_dumbbell', 10)).toBe(1);
    expect(loadIncrement('machine', 80)).toBe(5);
  });
});

describe('métricas de musculação', () => {
  it('volume = soma de carga × reps das séries concluídas (sem aquecimento)', () => {
    const s = exerciseStats(ex([set(10, 10, null, 'warmup'), set(20, 10), set(20, 8), { ...set(20, 8), done: false }]));
    expect(s.volume).toBe(360);
    expect(s.setsDone).toBe(2);
    expect(s.partial).toBe(false);
  });
  it('modo rápido não inventa séries', () => {
    const s = exerciseStats(ex([], { mode: 'quick', quick: { topLoad: 50, reps: 8, setsDone: 3, rpe: 8 } }));
    expect(s.volume).toBe(400);
    expect(s.partial).toBe(true);
    expect(s.totalReps).toBeNull();
  });
  it('peso corporal soma o peso do usuário', () => {
    const s = exerciseStats(ex([set(0, 10)], { loadType: 'bodyweight' }), 80);
    expect(s.volume).toBe(800);
  });
  it('1RM estimado (Epley) só até 12 reps', () => {
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1);
    expect(e1rm(100, 15)).toBeNull();
  });
  it('detecta recorde de carga', () => {
    const w = (id: string, date: string, load: number): Workout => ({ id, createdAt: 0, updatedAt: 0, sync: 0, date, templateId: 't', templateName: 'B', status: 'done', startedAt: Date.parse(date), endedAt: null, pausedAt: null, pausedMs: 0, durationSec: 3600, bodyWeight: 80, exercises: [ex([set(load, 10), set(load, 10), set(load, 10)])], notes: '', rpe: null });
    const a = w('a', '2026-01-01', 20), b = w('b', '2026-01-08', 22);
    const prs = detectPRs(b, [a, b]);
    expect(prs.some((p) => p.kind === 'carga' && p.value === 22)).toBe(true);
    expect(detectPRs(a, [a, b])).toHaveLength(0);
  });
});
