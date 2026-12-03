import Dexie, { type Table } from 'dexie';
import type * as T from './types';

export class HybridDB extends Dexie {
  profile!: Table<T.Profile, string>;
  exercises!: Table<T.Exercise, string>;
  templates!: Table<T.Template, string>;
  planSlots!: Table<T.PlanSlot, string>;
  planOverrides!: Table<T.PlanOverride, string>;
  workouts!: Table<T.Workout, string>;
  activities!: Table<T.Activity, string>;
  shoes!: Table<T.Shoe, string>;
  dietMeals!: Table<T.DietMeal, string>;
  foods!: Table<T.Food, string>;
  mealLogs!: Table<T.MealLog, string>;
  water!: Table<T.WaterLog, string>;
  gut!: Table<T.GutLog, string>;
  fasts!: Table<T.Fast, string>;
  body!: Table<T.BodyLog, string>;
  photos!: Table<T.Photo, string>;
  checkins!: Table<T.Checkin, string>;
  sports!: Table<T.CustomSport, string>;
  mealShortcuts!: Table<T.MealShortcut, string>;
  tombstones!: Table<T.Tombstone, string>;
  meta!: Table<T.Meta, string>;

  constructor(name = 'hybrid-performance') {
    super(name);
    this.version(1).stores({
      profile: 'id, updatedAt, sync',
      exercises: 'id, name, muscleGroup, updatedAt, sync',
      templates: 'id, code, order, updatedAt, sync',
      planSlots: 'id, weekday, updatedAt, sync',
      planOverrides: 'id, date, toDate, slotId, updatedAt, sync',
      workouts: 'id, date, status, templateId, updatedAt, sync',
      activities: 'id, date, sport, shoeId, updatedAt, sync',
      shoes: 'id, updatedAt, sync',
      dietMeals: 'id, order, updatedAt, sync',
      foods: 'id, name, barcode, updatedAt, sync',
      mealLogs: 'id, date, planMealId, updatedAt, sync',
      water: 'id, date, updatedAt, sync',
      gut: 'id, date, updatedAt, sync',
      fasts: 'id, start, updatedAt, sync',
      body: 'id, date, updatedAt, sync',
      photos: 'id, date, updatedAt, sync',
      checkins: 'id, date, updatedAt, sync',
      sports: 'id, updatedAt, sync',
      tombstones: 'id, table',
      meta: 'key',
    });
    // v2: atalhos de refeições frequentes (os dados existentes são mantidos)
    this.version(2).stores({ mealShortcuts: 'id, order, updatedAt, sync' });
  }
}

export const DATA_TABLES = [
  'profile', 'exercises', 'templates', 'planSlots', 'planOverrides', 'workouts', 'activities', 'shoes',
  'dietMeals', 'foods', 'mealLogs', 'water', 'gut', 'fasts', 'body', 'photos', 'checkins', 'sports', 'mealShortcuts',
] as const;
export type DataTable = (typeof DATA_TABLES)[number];

export let db = new HybridDB();
/** usado nos testes */
export function _setDb(d: HybridDB) { db = d; }

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export type Draft<R extends T.Base> = Omit<R, 'id' | 'createdAt' | 'updatedAt' | 'sync'> & Partial<T.Base>;

/** Cria ou atualiza um registro, mantendo createdAt/updatedAt e marcando como pendente de sync. */
export async function save<R extends T.Base>(table: DataTable, rec: Draft<R>): Promise<R> {
  const now = Date.now();
  const t = db.table(table);
  const existing = rec.id ? await t.get(rec.id) : undefined;
  const full = {
    ...rec,
    id: rec.id ?? uid(),
    createdAt: existing?.createdAt ?? rec.createdAt ?? now,
    updatedAt: now,
    sync: 0,
  } as unknown as R;
  await t.put(full);
  return full;
}

export async function remove(table: DataTable, id: string) {
  await db.transaction('rw', db.table(table), db.tombstones, async () => {
    await db.table(table).delete(id);
    await db.tombstones.put({ id, table, deletedAt: Date.now() });
  });
}

export async function getMeta<V>(key: string, fallback: V): Promise<V> {
  const m = await db.meta.get(key);
  return (m?.value as V) ?? fallback;
}
export async function setMeta(key: string, value: unknown) { await db.meta.put({ key, value }); }
