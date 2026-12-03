import type { AllData } from './data';
import { workoutStats, detectPRs } from './strength';
import { weekSummary } from './report';
import { weekStart, addDays, today } from './date';

export interface Achievement { id: string; title: string; desc: string; done: boolean; progress?: string }

export function computeAchievements(d: AllData): Achievement[] {
  const done = d.workouts.filter((w) => w.status === 'done');
  const total = done.length + d.activities.length;
  const km = d.activities.filter((a) => a.sport === 'run').reduce((s, a) => s + (a.distanceKm ?? 0), 0);
  const anyPR = done.some((w) => detectPRs(w, d.workouts).length > 0);
  const anyLoadPR = done.some((w) => detectPRs(w, d.workouts).some((p) => p.kind === 'carga'));
  let fullWeek = false;
  for (let s = weekStart(addDays(today(), -7)), i = 0; i < 52 && !fullWeek; s = addDays(s, -7), i++) {
    const w = weekSummary(d, s);
    if (w.plannedAll > 0 && w.matchedAll === w.plannedAll) fullWeek = true;
  }
  return [
    { id: 'first', title: 'Primeiro treino', desc: 'Registrou a primeira atividade', done: total >= 1 },
    { id: '10', title: '10 treinos', desc: '10 atividades concluídas', done: total >= 10, progress: `${Math.min(total, 10)}/10` },
    { id: '50', title: '50 treinos', desc: '50 atividades concluídas', done: total >= 50, progress: `${Math.min(total, 50)}/50` },
    { id: '100km', title: '100 km de corrida', desc: 'Quilometragem acumulada', done: km >= 100, progress: `${Math.min(Math.round(km), 100)}/100 km` },
    { id: 'pr', title: 'Recorde pessoal', desc: 'Bateu um recorde na musculação', done: anyPR },
    { id: 'week', title: 'Semana completa', desc: 'Cumpriu todo o planejamento de uma semana', done: fullWeek },
    { id: 'load', title: 'Evolução de carga', desc: 'Superou a maior carga anterior em um exercício', done: anyLoadPR },
    { id: 'vol', title: '100 t levantadas', desc: 'Volume acumulado de musculação', done: done.reduce((s, w) => s + workoutStats(w).volume, 0) >= 100000 },
  ];
}
