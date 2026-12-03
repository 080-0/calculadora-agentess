import type { AllData } from './data';
import { addDays, range, today, fmtNum, fmtDuration, fmtPace } from './date';
import { plannedForDate, doneForDate, matchPlan } from './plan';
import { sumLogs } from './nutrition';
import { exerciseHistory, workoutStats, detectPRs, type PR } from './strength';
import { paceOf } from './sports';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function weekSummary(d: AllData, start: string) {
  const end = addDays(start, 6);
  const days = range(start, end);
  const last = end < today() ? end : today();
  let plannedStrength = 0, plannedRun = 0, doneStrengthMatched = 0, doneRunMatched = 0, plannedAll = 0, matchedAll = 0;
  for (const day of days) {
    const planned = plannedForDate(day, d.slots, d.overrides).filter((p) => !p.optional);
    const done = doneForDate(day, d.workouts, d.activities);
    const m = matchPlan(planned, done);
    planned.forEach((p, i) => {
      if (day > last) return;
      plannedAll++; if (m[i]) matchedAll++;
      if (p.kind === 'strength') { plannedStrength++; if (m[i]) doneStrengthMatched++; }
      if (p.kind === 'run') { plannedRun++; if (m[i]) doneRunMatched++; }
    });
  }
  const inWeek = <X extends { date: string }>(xs: X[]) => xs.filter((x) => x.date >= start && x.date <= end);
  const workouts = inWeek(d.workouts).filter((w) => w.status === 'done');
  const acts = inWeek(d.activities);
  const runs = acts.filter((a) => a.sport === 'run');
  const cardio = acts.filter((a) => a.sport === 'cardio');
  const volume = workouts.reduce((s, w) => s + workoutStats(w).volume, 0);
  const runKm = runs.reduce((s, a) => s + (a.distanceKm ?? 0), 0);
  const runSec = runs.reduce((s, a) => s + (a.durationSec ?? 0), 0);
  const cardioSec = cardio.reduce((s, a) => s + (a.durationSec ?? 0), 0);
  const activeSec = workouts.reduce((s, w) => s + w.durationSec, 0) + acts.reduce((s, a) => s + (a.durationSec ?? 0), 0);
  const logDays = days.filter((day) => d.mealLogs.some((l) => l.date === day));
  const dayTotals = logDays.map((day) => sumLogs(d.mealLogs.filter((l) => l.date === day)));
  const waterDays = days.filter((day) => d.water.some((w) => w.date === day)).map((day) => d.water.filter((w) => w.date === day).reduce((s, w) => s + w.ml, 0));
  const gut = inWeek(d.gut);
  const checkins = inWeek(d.checkins);
  const body = inWeek(d.body);
  const prs: PR[] = workouts.flatMap((w) => detectPRs(w, d.workouts));
  return {
    start, end, plannedStrength, plannedRun, doneStrength: workouts.length, doneStrengthMatched, doneRunMatched, runs: runs.length, plannedAll, matchedAll,
    volume, runKm, runSec, runPace: runKm ? runSec / runKm : null, cardioSec, cardioCount: cardio.length, activeSec,
    avgKcal: avg(dayTotals.map((t) => t.kcal)), avgProtein: avg(dayTotals.map((t) => t.p)), nutritionDays: logDays.length,
    avgWater: avg(waterDays), gutDays: gut.length, avgBloating: avg(gut.map((g) => g.bloating)),
    avgSleep: avg(checkins.map((c) => c.sleepHours).filter((x): x is number => x != null)),
    avgSleepQ: avg(checkins.map((c) => c.sleepQuality).filter((x): x is number => x != null)),
    weightStart: body.find((b) => b.weight != null)?.weight ?? null,
    weightEnd: [...body].reverse().find((b) => b.weight != null)?.weight ?? null,
    abdStart: body.find((b) => b.abdomen != null)?.abdomen ?? null,
    abdEnd: [...body].reverse().find((b) => b.abdomen != null)?.abdomen ?? null,
    prs, workouts,
  };
}

/** Relatório textual — só gera frases quando há dados suficientes. */
export function weeklyReport(d: AllData, start: string) {
  const s = weekSummary(d, start);
  const prev = weekSummary(d, addDays(start, -7));
  const lines: { section: string; text: string }[] = [];
  const add = (section: string, text: string) => lines.push({ section, text });

  if (s.plannedAll) add('Planejamento', `Você concluiu ${s.doneStrengthMatched}/${s.plannedStrength} treinos de musculação e ${s.doneRunMatched}/${s.plannedRun} corridas planejadas (${Math.round((s.matchedAll / s.plannedAll) * 100)}% do planejamento até agora).`);
  if (s.volume > 0) {
    const pv = prev.volume;
    add('Musculação', `Volume total registrado: ${fmtNum(s.volume)} kg${pv > 0 ? ` (${s.volume >= pv ? '+' : ''}${fmtNum(((s.volume - pv) / pv) * 100)}% vs. semana anterior)` : ''}.`);
  }
  // evolução de carga por exercício: compara a carga máxima da semana com o registro anterior
  const seen = new Set<string>();
  for (const w of s.workouts) for (const e of w.exercises) {
    if (seen.has(e.exerciseId)) continue; seen.add(e.exerciseId);
    const hist = exerciseHistory(d.workouts, e.exerciseId);
    const cur = hist.find((h) => h.workout.date >= s.start && h.workout.date <= s.end);
    const before = hist.find((h) => h.workout.date < s.start);
    if (cur?.stats.topLoad && before?.stats.topLoad && cur.stats.topLoad !== before.stats.topLoad) {
      const pct = ((cur.stats.topLoad - before.stats.topLoad) / before.stats.topLoad) * 100;
      add('Evolução de carga', `${e.name}: ${before.stats.topLoad} → ${cur.stats.topLoad} kg (${pct > 0 ? '+' : ''}${fmtNum(pct)}% em relação ao registro anterior).`);
    }
  }
  for (const pr of s.prs) add('Recordes', `Novo recorde (${pr.kind}) em ${pr.exercise}: ${fmtNum(pr.value, 1)}${pr.kind === 'volume' ? ' kg de volume' : ' kg'}.`);
  if (s.runs) add('Corrida', `${fmtNum(s.runKm, 1)} km em ${s.runs} corrida(s), tempo ${fmtDuration(s.runSec, false)}, pace médio ${fmtPace(s.runPace)}/km${prev.runKm ? ` (semana anterior: ${fmtNum(prev.runKm, 1)} km)` : ''}.`);
  if (s.cardioCount) add('Cardio', `${s.cardioCount} sessão(ões) de cardio, ${fmtDuration(s.cardioSec, false)} no total.`);
  if (s.nutritionDays >= 3) add('Nutrição', `Média de ${fmtNum(s.avgKcal)} kcal e ${fmtNum(s.avgProtein)} g de proteína/dia (${s.nutritionDays} dias com registro).`);
  else if (s.nutritionDays) add('Nutrição', `Apenas ${s.nutritionDays} dia(s) com registro alimentar — poucos dados para calcular médias confiáveis.`);
  if (s.avgWater != null) add('Hidratação', `Média de ${fmtNum(s.avgWater / 1000, 1)} L/dia nos dias registrados.`);
  if (s.weightStart != null && s.weightEnd != null && s.weightStart !== s.weightEnd) add('Corpo', `Peso: ${fmtNum(s.weightStart, 1)} → ${fmtNum(s.weightEnd, 1)} kg.`);
  else if (s.weightEnd != null) add('Corpo', `Peso registrado: ${fmtNum(s.weightEnd, 1)} kg.`);
  if (s.abdStart != null && s.abdEnd != null && s.abdStart !== s.abdEnd) add('Corpo', `Circunferência abdominal: ${fmtNum(s.abdStart, 1)} → ${fmtNum(s.abdEnd, 1)} cm.`);
  if (s.gutDays) add('Saúde intestinal', `${s.gutDays} dia(s) registrados; inchaço médio ${fmtNum(s.avgBloating, 1)}/10.`);
  if (s.avgSleep != null) add('Sono', `Média de ${fmtNum(s.avgSleep, 1)} h de sono${s.avgSleepQ != null ? `, qualidade ${fmtNum(s.avgSleepQ, 1)}/5` : ''}.`);

  const tips: string[] = [];
  if (s.plannedStrength && s.doneStrengthMatched < s.plannedStrength && s.end < today()) tips.push('Alguns treinos de musculação ficaram pendentes: veja se dá para reprogramar sem comprometer o descanso.');
  if (s.avgProtein != null && s.avgProtein < d.profile.proteinTarget * 0.9) tips.push(`A média de proteína ficou abaixo da meta (${d.profile.proteinTarget} g). Distribuir proteína entre as refeições pode ajudar.`);
  if (s.avgSleep != null && s.avgSleep < 7) tips.push('O sono médio ficou abaixo de 7 h. Com despertar às 04h30, dormir mais cedo favorece a recuperação.');
  if (prev.runKm > 0 && s.runKm > prev.runKm * 1.3) tips.push('A quilometragem subiu mais de 30% em relação à semana anterior: progrida com cautela.');
  if (s.avgBloating != null && s.avgBloating >= 5) tips.push('Inchaço médio elevado: os registros podem ajudar seu nutricionista/médico a investigar gatilhos.');
  return { summary: s, lines, tips };
}
