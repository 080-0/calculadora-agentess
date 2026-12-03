import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type * as T from '../db/types';

export interface AllData {
  profile: T.Profile;
  exercises: T.Exercise[];
  templates: T.Template[];
  slots: T.PlanSlot[];
  overrides: T.PlanOverride[];
  workouts: T.Workout[];
  activities: T.Activity[];
  shoes: T.Shoe[];
  dietMeals: T.DietMeal[];
  mealLogs: T.MealLog[];
  water: T.WaterLog[];
  gut: T.GutLog[];
  fasts: T.Fast[];
  body: T.BodyLog[];
  checkins: T.Checkin[];
  sports: T.CustomSport[];
}

/** Carrega (de forma reativa) os dados principais. Atualiza automaticamente após qualquer gravação. */
export function useData(): AllData | undefined {
  return useLiveQuery(async () => {
    const [profile, exercises, templates, slots, overrides, workouts, activities, shoes, dietMeals, mealLogs, water, gut, fasts, body, checkins, sports] = await Promise.all([
      db.profile.get('me'), db.exercises.toArray(), db.templates.orderBy('order').toArray(), db.planSlots.toArray(), db.planOverrides.toArray(),
      db.workouts.toArray(), db.activities.toArray(), db.shoes.toArray(), db.dietMeals.orderBy('order').toArray(), db.mealLogs.toArray(),
      db.water.toArray(), db.gut.toArray(), db.fasts.toArray(), db.body.toArray(), db.checkins.toArray(), db.sports.toArray(),
    ]);
    if (!profile) return undefined;
    checkins.sort((a, b) => a.date.localeCompare(b.date));
    body.sort((a, b) => a.date.localeCompare(b.date) || (a.period === 'manhã' ? -1 : 1));
    return { profile, exercises, templates, slots, overrides, workouts, activities, shoes, dietMeals, mealLogs, water, gut, fasts, body, checkins, sports };
  }, []);
}

export function currentWeight(d: Pick<AllData, 'body' | 'profile'>): number {
  const w = [...d.body].reverse().find((b) => b.weight != null);
  return w?.weight ?? d.profile.startWeight;
}
