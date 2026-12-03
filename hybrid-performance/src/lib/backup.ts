import { db, DATA_TABLES, setMeta, type DataTable } from '../db/db';
import type { Workout, Activity, BodyLog } from '../db/types';
import { exerciseStats } from './strength';
import { paceOf, speedOf } from './sports';
import { fmtPace } from './date';

export const BACKUP_FORMAT = 'hybrid-performance-backup';

export async function exportAll() {
  const tables: Record<string, unknown[]> = {};
  for (const t of DATA_TABLES) tables[t] = await db.table(t).toArray();
  const meta = await db.meta.toArray();
  return { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), tables, meta };
}

export interface ImportResult { inserted: number; updated: number; skipped: number }
/** Importa um backup. merge: mantém o registro mais recente (updatedAt); replace: apaga tudo antes. */
export async function importAll(json: unknown, mode: 'merge' | 'replace' = 'merge'): Promise<ImportResult> {
  const data = json as { format?: string; tables?: Record<string, { id: string; updatedAt: number }[]>; meta?: { key: string; value: unknown }[] };
  if (!data || data.format !== BACKUP_FORMAT || typeof data.tables !== 'object') throw new Error('Arquivo não é um backup válido do Hybrid Performance.');
  const res: ImportResult = { inserted: 0, updated: 0, skipped: 0 };
  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') for (const t of DATA_TABLES) await db.table(t).clear();
    for (const t of DATA_TABLES) {
      const rows = data.tables![t];
      if (!Array.isArray(rows)) continue;
      for (const r of rows) {
        if (!r || typeof r.id !== 'string') { res.skipped++; continue; }
        const cur = await db.table(t).get(r.id);
        if (!cur) { await db.table(t).put({ ...r, sync: 0 }); res.inserted++; }
        else if ((r.updatedAt ?? 0) > (cur.updatedAt ?? 0)) { await db.table(t).put({ ...r, sync: 0 }); res.updated++; }
        else res.skipped++;
      }
    }
    if (mode === 'replace' && Array.isArray(data.meta)) for (const m of data.meta) if (m.key !== 'sync') await db.meta.put(m);
    await db.meta.put({ key: 'seeded', value: true });
  });
  return res;
}

export async function wipeAll() {
  await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });
}

const csvCell = (v: unknown) => {
  if (v == null) return '';
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCSV = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n');
const dec = (n: number | null | undefined, d = 2) => (n == null ? '' : n.toFixed(d).replace('.', ','));

export function workoutsCSV(ws: Workout[]) {
  const rows: unknown[][] = [['data', 'treino', 'duracao_min', 'exercicio', 'grupo', 'modo', 'serie', 'tipo', 'carga_kg', 'reps', 'rir', 'series_concluidas(modo rapido)', 'percepcao_esforco', 'volume_kg']];
  for (const w of [...ws].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const e of w.exercises) {
      if (e.mode === 'quick') {
        const s = exerciseStats(e, w.bodyWeight);
        rows.push([w.date, w.templateName, Math.round(w.durationSec / 60), e.name, e.muscleGroup, 'rápido', '', 'maior carga', dec(e.quick.topLoad, 1), e.quick.reps, '', e.quick.setsDone, e.quick.rpe, dec(s.volume, 0)]);
      } else e.sets.forEach((s, i) => {
        if (!s.done) return;
        rows.push([w.date, w.templateName, Math.round(w.durationSec / 60), e.name, e.muscleGroup, 'detalhado', i + 1, s.type, dec(s.load, 1), s.reps, s.rir, '', '', dec((s.load ?? 0) * (s.reps ?? 0), 0)]);
      });
    }
  }
  return toCSV(rows);
}
export function activitiesCSV(acts: Activity[]) {
  const rows: unknown[][] = [['data', 'modalidade', 'tipo', 'distancia_km', 'duracao_min', 'pace_min_km', 'velocidade_kmh', 'fc_media', 'fc_max', 'calorias', 'elevacao_m', 'cadencia', 'potencia_w', 'esforco', 'local', 'observacoes']];
  for (const a of [...acts].sort((x, y) => x.date.localeCompare(y.date)))
    rows.push([a.date, a.sport, a.subtype, dec(a.distanceKm), a.durationSec ? dec(a.durationSec / 60, 1) : '', a.sport === 'run' ? fmtPace(paceOf(a)) : '', dec(speedOf(a), 1), a.avgHr, a.maxHr, a.calories, a.elevationM, a.cadence, a.powerW, a.rpe, a.location, a.notes]);
  return toCSV(rows);
}
export function bodyCSV(b: BodyLog[]) {
  const rows: unknown[][] = [['data', 'periodo', 'peso_kg', 'abdomen_cm', 'cintura_cm', 'peitoral_cm', 'braco_cm', 'coxa_cm', 'gordura_%', 'massa_muscular_kg']];
  for (const x of [...b].sort((a, c) => a.date.localeCompare(c.date))) rows.push([x.date, x.period, dec(x.weight, 1), dec(x.abdomen, 1), dec(x.waist, 1), dec(x.chest, 1), dec(x.arm, 1), dec(x.thigh, 1), dec(x.bodyFat, 1), dec(x.muscleMass, 1)]);
  return toCSV(rows);
}

/** Baixa (ou compartilha no iPhone) um arquivo gerado no aparelho. */
export async function downloadFile(name: string, content: string | Blob, mime = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime + ';charset=utf-8' });
  const file = new File([blob], name, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (/iPhone|iPad/.test(navigator.userAgent) && nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch { /* cancelado → tenta download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function backupNow() {
  const data = await exportAll();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  await downloadFile(`hybrid-performance-backup-${stamp}.json`, JSON.stringify(data), 'application/json');
  const p = await db.profile.get('me');
  if (p) await db.profile.put({ ...p, lastBackupAt: Date.now() });
  await setMeta('lastBackupAt', Date.now());
}

export type { DataTable };
