import type { Activity, SportKind, Workout } from '../db/types';
import { Dumbbell, Footprints, Bike, Flame, Zap, Activity as ActIcon, Moon } from 'lucide-react';

export const SPORT_META: Record<SportKind | 'rest', { label: string; color: string; icon: typeof Dumbbell }> = {
  strength: { label: 'Musculação', color: 'var(--c-strength)', icon: Dumbbell },
  run: { label: 'Corrida', color: 'var(--c-run)', icon: Footprints },
  cardio: { label: 'Bike/Cardio', color: 'var(--c-cardio)', icon: Bike },
  hyrox: { label: 'HYROX', color: 'var(--c-hyrox)', icon: Zap },
  crossfit: { label: 'CrossFit', color: 'var(--c-crossfit)', icon: Flame },
  other: { label: 'Outros', color: 'var(--c-other)', icon: ActIcon },
  rest: { label: 'Descanso', color: 'var(--rest)', icon: Moon },
};

export const RUN_TYPES = ['Rodagem leve', 'Regenerativo', 'Intervalado', 'Tempo run', 'Progressivo', 'Fartlek', 'Longão', 'Prova', 'Outros'];
export const CARDIO_TYPES = ['Bike ergométrica', 'Ciclismo outdoor', 'Spinning', 'Esteira', 'Elíptico', 'Escada', 'Remo ergométrico', 'Outros'];
export const HYROX_STATIONS = ['SkiErg', 'Sled Push', 'Sled Pull', 'Burpee Broad Jumps', 'Rowing', 'Farmers Carry', 'Sandbag Lunges', 'Wall Balls', 'Corrida'];
export const CROSSFIT_FORMATS = ['WOD', 'AMRAP', 'EMOM', 'For Time', 'Strength', 'Treino técnico', 'Personalizado'];

export const paceOf = (a: Pick<Activity, 'durationSec' | 'distanceKm'>) =>
  a.durationSec && a.distanceKm ? a.durationSec / a.distanceKm : null;
export const speedOf = (a: Pick<Activity, 'durationSec' | 'distanceKm'>) =>
  a.durationSec && a.distanceKm ? a.distanceKm / (a.durationSec / 3600) : null;

const MET: Record<SportKind, number> = { strength: 5, run: 9.8, cardio: 7, hyrox: 9, crossfit: 8, other: 6 };

/** Calorias da atividade: valor informado quando existe; senão estimativa por MET. */
export function activityCalories(a: Activity, weightKg: number): { kcal: number; estimated: boolean } {
  if (a.calories != null) return { kcal: a.calories, estimated: false };
  if (a.sport === 'run' && a.distanceKm) return { kcal: Math.round(weightKg * a.distanceKm), estimated: true };
  if (!a.durationSec) return { kcal: 0, estimated: true };
  return { kcal: Math.round(MET[a.sport] * weightKg * (a.durationSec / 3600)), estimated: true };
}
export function workoutCalories(w: Workout, weightKg: number) {
  return Math.round(MET.strength * weightKg * (w.durationSec / 3600));
}

/** Recordes de 5 km / 10 km / 21,1 km: apenas corridas com distância compatível (±3%). */
export const RACE_DISTANCES = [
  { key: '5k', label: '5 km', km: 5 },
  { key: '10k', label: '10 km', km: 10 },
  { key: '21k', label: 'Meia maratona', km: 21.0975 },
];
export function raceRecords(runs: Activity[]) {
  return RACE_DISTANCES.map((d) => {
    const c = runs.filter((r) => r.distanceKm && r.durationSec && Math.abs(r.distanceKm - d.km) / d.km <= 0.03);
    const best = c.sort((a, b) => a.durationSec! - b.durationSec!)[0];
    return { ...d, best: best ?? null };
  });
}
