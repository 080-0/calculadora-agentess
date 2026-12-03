import { describe, it, expect, beforeEach } from 'vitest';
import { HybridDB, _setDb, db, save, remove } from '../db/db';
import { seedIfEmpty, addNewSeedFoods } from '../db/seed';
import { FOOD_SEED } from '../db/foods';
import { setMeta } from '../db/db';
import { exportAll, importAll, wipeAll } from '../lib/backup';
import type { Activity, Workout } from '../db/types';

beforeEach(async () => {
  const fresh = new HybridDB('test-' + Math.random());
  _setDb(fresh);
  await seedIfEmpty();
});

describe('banco local', () => {
  it('cadastra perfil, treinos A–D, planejamento e dieta iniciais', async () => {
    const p = await db.profile.get('me');
    expect(p).toMatchObject({ age: 31, heightCm: 183, startWeight: 81, proteinTarget: 160 });
    expect(p!.kcalByWeekday).toEqual([2200, 2300, 2600, 2200, 2600, 2300, 2700]);
    const t = await db.templates.orderBy('order').toArray();
    expect(t.map((x) => x.code)).toEqual(['A', 'B', 'C', 'D']);
    expect(t.map((x) => x.items.length)).toEqual([7, 7, 7, 8]);
    expect(await db.planSlots.count()).toBe(8);
    expect(await db.dietMeals.count()).toBe(6);
  });
  it('seed é idempotente', async () => {
    await seedIfEmpty();
    expect(await db.templates.count()).toBe(4);
  });
  it('adiciona alimentos novos da base a bancos antigos sem duplicar', async () => {
    expect(await addNewSeedFoods()).toBe(0);
    const pq = await db.foods.where('name').equals('Pão de queijo').first();
    await db.foods.delete(pq!.id);
    await setMeta('foodSeedVersion', 1);
    expect(await addNewSeedFoods()).toBe(1);
    expect(await db.foods.count()).toBe(FOOD_SEED.length);
    expect(await addNewSeedFoods()).toBe(0);
  });
  it('save mantém createdAt, atualiza updatedAt e marca sync pendente', async () => {
    const a = await save<Activity>('activities', { date: '2026-12-01', sport: 'run', subtype: 'Rodagem', durationSec: 1500, distanceKm: 5, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, rpe: null });
    expect(a.id).toBeTruthy();
    expect(a.sync).toBe(0);
    await new Promise((r) => setTimeout(r, 5));
    const b = await save<Activity>('activities', { ...a, distanceKm: 6 });
    expect(b.createdAt).toBe(a.createdAt);
    expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
    expect(await db.activities.count()).toBe(1);
  });
  it('remove registra tombstone para sincronização', async () => {
    const a = await save<Activity>('activities', { date: '2026-12-01', sport: 'run', subtype: 'x', durationSec: 1, distanceKm: 1, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, rpe: null });
    await remove('activities', a.id);
    expect(await db.activities.get(a.id)).toBeUndefined();
    expect((await db.tombstones.get(a.id))?.table).toBe('activities');
  });
  it('backup JSON: exporta, apaga e restaura sem duplicar', async () => {
    await save<Workout>('workouts', { date: '2026-12-01', templateId: null, templateName: 'Livre', status: 'done', startedAt: 1, endedAt: 2, pausedAt: null, pausedMs: 0, durationSec: 3600, bodyWeight: 81, exercises: [], notes: '', rpe: null });
    const backup = JSON.parse(JSON.stringify(await exportAll()));
    await wipeAll();
    expect(await db.workouts.count()).toBe(0);
    const r = await importAll(backup, 'merge');
    expect(r.inserted).toBeGreaterThan(0);
    expect(await db.workouts.count()).toBe(1);
    const r2 = await importAll(backup, 'merge');
    expect(r2.inserted).toBe(0);
    expect(await db.workouts.count()).toBe(1);
  });
  it('rejeita arquivo que não é backup', async () => {
    await expect(importAll({ foo: 1 })).rejects.toThrow(/backup válido/);
  });
});
