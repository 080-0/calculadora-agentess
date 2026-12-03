import type { Activity, PlanOverride, PlanSlot, SportKind, Workout } from '../db/types';
import { weekday, today } from './date';

export interface PlannedItem {
  slotId: string;
  kind: PlanSlot['kind'];
  label: string;
  time: string;
  period: PlanSlot['period'];
  templateId: string | null;
  optional: boolean;
  movedFrom?: string;
}

export function slotActive(s: PlanSlot, date: string) {
  return s.validFrom <= date && (s.validTo == null || s.validTo >= date);
}

/** Treinos planejados para a data, considerando vigência do plano e reprogramações. */
export function plannedForDate(date: string, slots: PlanSlot[], overrides: PlanOverride[]): PlannedItem[] {
  const wd = weekday(date);
  const removed = new Set(overrides.filter((o) => o.date === date).map((o) => o.slotId));
  const out: PlannedItem[] = slots
    .filter((s) => s.weekday === wd && slotActive(s, date) && s.kind !== 'rest' && !removed.has(s.id))
    .map((s) => toItem(s));
  for (const o of overrides) {
    if (o.action === 'move' && o.toDate === date) {
      const s = slots.find((x) => x.id === o.slotId);
      if (s) out.push({ ...toItem(s), time: o.toTime ?? s.time, movedFrom: o.date });
    }
  }
  return out.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
}
const toItem = (s: PlanSlot): PlannedItem => ({ slotId: s.id, kind: s.kind, label: s.label, time: s.time, period: s.period, templateId: s.templateId ?? null, optional: !!s.optional });

export interface DoneItem { kind: SportKind; label: string; id: string; type: 'workout' | 'activity' }
export function doneForDate(date: string, workouts: Workout[], activities: Activity[]): DoneItem[] {
  return [
    ...workouts.filter((w) => w.date === date && w.status === 'done').map((w) => ({ kind: 'strength' as SportKind, label: w.templateName, id: w.id, type: 'workout' as const })),
    ...activities.filter((a) => a.date === date).map((a) => ({ kind: a.sport, label: a.title || a.subtype, id: a.id, type: 'activity' as const })),
  ];
}

export type DayStatus = 'done' | 'partial' | 'missed' | 'rest' | 'future' | 'pending';
export const STATUS_COLOR: Record<DayStatus, string> = {
  done: 'var(--ok)', partial: 'var(--warn)', missed: 'var(--bad)', rest: 'var(--rest)', future: 'var(--future)', pending: 'var(--future)',
};
export const STATUS_LABEL: Record<DayStatus, string> = {
  done: 'Concluído', partial: 'Parcial', missed: 'Não realizado', rest: 'Descanso', future: 'Programado', pending: 'Hoje — pendente',
};

/** Casa planejado × realizado por modalidade. */
export function matchPlan(planned: PlannedItem[], done: DoneItem[]) {
  const pool = done.map((d) => d.kind);
  const matched = planned.map((p) => {
    const i = pool.indexOf(p.kind as SportKind);
    if (i >= 0) { pool.splice(i, 1); return true; }
    return false;
  });
  return matched;
}

export function dayStatus(date: string, planned: PlannedItem[], done: DoneItem[], now = today()): DayStatus {
  const required = planned.filter((p) => !p.optional);
  const matched = matchPlan(required, done);
  const n = matched.filter(Boolean).length;
  if (date > now) return required.length ? 'future' : 'rest';
  if (!required.length) return done.length ? 'done' : 'rest';
  if (n === required.length) return 'done';
  if (date === now) return n > 0 ? 'partial' : 'pending';
  return n > 0 || done.length > 0 ? 'partial' : 'missed';
}
