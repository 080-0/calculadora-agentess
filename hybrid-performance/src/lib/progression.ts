import type { LoadType, WorkoutExercise } from '../db/types';
import { exerciseStats, workingSets } from './strength';

export type Action = 'increase' | 'maintain' | 'reduce' | 'none';
export interface Suggestion {
  action: Action;
  title: string;
  detail: string;
  nextLoad?: number | null;
  stagnation?: boolean;
  notes: string[];
}
export interface Target { sets: number; repMin: number; repMax: number }

const round = (n: number, step = 0.5) => Math.round(n / step) * step;

/** Menor incremento razoável por tipo de carga (aprox. 2,5–5%). */
export function loadIncrement(loadType: LoadType, load: number): number {
  switch (loadType) {
    case 'per_dumbbell': return load < 12 ? 1 : 2;
    case 'machine': return load < 50 ? 2.5 : 5;
    case 'total': return load < 60 ? 2.5 : 5;
    case 'bodyweight': return 2.5;
  }
}

/**
 * Dupla progressão: primeiro aumentam as repetições dentro da faixa; quando TODAS as séries
 * planejadas atingem o topo da faixa com esforço compatível, sugere-se um pequeno aumento de carga.
 * Nunca altera a carga automaticamente — apenas sugere.
 * @param history registros anteriores do exercício, mais recente primeiro
 */
export function suggestProgression(history: WorkoutExercise[], target: Target, opts: { lowReadiness?: boolean; loadType?: LoadType } = {}): Suggestion {
  const notes: string[] = [];
  const last = history[0];
  if (!last) {
    return { action: 'none', title: 'Primeiro registro', detail: `Escolha uma carga que permita ${target.repMin}–${target.repMax} repetições com 1–3 repetições em reserva (RIR).`, notes };
  }
  const loadType = opts.loadType ?? last.loadType;
  let res: Suggestion;

  if (last.mode === 'quick') {
    const q = last.quick;
    if (q.topLoad == null || q.reps == null) return { action: 'none', title: 'Dados insuficientes', detail: 'O último registro não tem carga e repetições.', notes };
    notes.push('Baseado no modo rápido (apenas a série de maior carga foi informada).');
    const inc = loadIncrement(loadType, q.topLoad);
    if (q.reps >= target.repMax && (q.setsDone ?? 0) >= target.sets && (q.rpe == null || q.rpe <= 8.5)) {
      res = { action: 'increase', title: `Sugestão: subir para ${round(q.topLoad + inc)} kg`, detail: `Você fez ${q.topLoad} kg × ${q.reps} em ${q.setsDone} séries. Aumente pouco e volte ao início da faixa (${target.repMin} reps).`, nextLoad: round(q.topLoad + inc), notes };
    } else if (q.reps < target.repMin && (q.rpe ?? 0) >= 9.5) {
      const next = round(q.topLoad * 0.93);
      res = { action: 'reduce', title: `Sugestão: reduzir para ~${next} kg`, detail: `${q.reps} reps ficou abaixo da faixa (${target.repMin}–${target.repMax}) com esforço máximo.`, nextLoad: next, notes };
    } else {
      res = { action: 'maintain', title: `Manter ${q.topLoad} kg`, detail: `Tente ${Math.min(q.reps + 1, target.repMax)} reps ou mais na próxima sessão.`, nextLoad: q.topLoad, notes };
    }
  } else {
    const ws = workingSets(last).filter((s) => s.type !== 'drop');
    if (!ws.length) return { action: 'none', title: 'Dados insuficientes', detail: 'Nenhuma série de trabalho concluída no último treino.', notes };
    const top = Math.max(...ws.map((s) => s.load ?? 0));
    const atTop = ws.filter((s) => (s.load ?? 0) === top);
    const rirs = ws.map((s) => s.rir).filter((r): r is number => r != null);
    const avgRir = rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null;
    const failures = ws.filter((s) => s.type === 'failure' || s.rir === 0).length;
    const allSameLoad = atTop.length === ws.length;
    const allAtMax = ws.length >= target.sets && allSameLoad && ws.every((s) => (s.reps ?? 0) >= target.repMax);
    const below = atTop.filter((s) => (s.reps ?? 0) < target.repMin);
    const inc = loadIncrement(loadType, top);
    const repsTxt = atTop.map((s) => s.reps).join(', ');

    if (allAtMax && (avgRir == null || avgRir >= 1)) {
      res = { action: 'increase', title: `Sugestão: subir para ${round(top + inc)} kg`, detail: `Todas as ${ws.length} séries chegaram a ${target.repMax}+ reps com ${top} kg${avgRir != null ? ` (RIR médio ${avgRir.toFixed(1)})` : ''}. Aumente pouco e recomece em ${target.repMin} reps.`, nextLoad: round(top + inc), notes };
    } else if (allAtMax) {
      res = { action: 'maintain', title: `Manter ${top} kg`, detail: 'Você atingiu o topo da faixa, mas no limite (RIR 0 / falha). Consolide a carga antes de subir.', nextLoad: top, notes };
    } else if (below.length >= Math.ceil(atTop.length / 2) && below.some((s) => (s.reps ?? 0) <= target.repMin - 2) && failures > 0) {
      const next = round(top * 0.93);
      res = { action: 'reduce', title: `Sugestão: reduzir para ~${next} kg`, detail: `Reps (${repsTxt}) ficaram bem abaixo da faixa ${target.repMin}–${target.repMax} chegando à falha. Uma carga menor deve melhorar a execução.`, nextLoad: next, notes };
    } else {
      res = { action: 'maintain', title: `Manter ${top} kg`, detail: `Reps: ${repsTxt}. Tente adicionar repetições até ${target.repMax} em todas as séries.`, nextLoad: top, notes };
    }
    if (failures >= 2) notes.push('Várias séries até a falha: monitore a fadiga.');
  }

  // estagnação: 3 sessões sem melhora do 1RM estimado e com a mesma carga máxima
  const stats = history.slice(0, 3).map((h) => exerciseStats(h));
  if (stats.length === 3 && stats.every((s) => s.bestE1rm != null)) {
    const [a, , c] = stats;
    if (a.bestE1rm! <= c.bestE1rm! + 0.01 && a.topLoad === c.topLoad) {
      res.stagnation = true;
      notes.push('Possível estagnação nas últimas 3 sessões. Avalie sono, alimentação, faixa de repetições ou uma semana mais leve.');
    }
  }
  if (opts.lowReadiness && res.action === 'increase') {
    notes.push('Seu check-in indica recuperação baixa hoje: pode ser melhor manter a carga.');
  }
  return res;
}

/** Comparação com a sessão anterior do mesmo exercício. */
export function compareWithPrevious(cur: WorkoutExercise, prev: WorkoutExercise | undefined) {
  if (!prev) return null;
  const a = exerciseStats(cur), b = exerciseStats(prev);
  return {
    loadDelta: a.topLoad != null && b.topLoad != null ? a.topLoad - b.topLoad : null,
    repsDelta: a.topLoad != null && a.topLoad === b.topLoad && a.repsAtTop != null && b.repsAtTop != null ? a.repsAtTop - b.repsAtTop : null,
    volumeDelta: !a.partial && !b.partial && a.volume && b.volume ? a.volume - b.volume : null,
    volumePct: !a.partial && !b.partial && a.volume && b.volume ? ((a.volume - b.volume) / b.volume) * 100 : null,
  };
}
