import type { Checkin } from '../db/types';

export type ReadinessLevel = 'boa' | 'moderada' | 'baixa';
export interface Readiness { score: number; level: ReadinessLevel; label: string; factors: string[] }

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Estimativa simples de prontidão a partir do check-in do dia (escalas 1–5).
 * NÃO é avaliação médica.
 */
export function computeReadiness(c: Checkin | undefined, history: Checkin[] = []): Readiness | null {
  if (!c) return null;
  const parts: number[] = [];
  const factors: string[] = [];
  if (c.sleepHours != null) {
    const s = c.sleepHours >= 7.5 ? 1 : c.sleepHours >= 6.5 ? 0.75 : c.sleepHours >= 5.5 ? 0.45 : 0.2;
    parts.push(s);
    if (s < 0.5) factors.push(`Sono curto (${c.sleepHours} h)`);
  }
  const scale = (v: number | null, invert: boolean, name: string) => {
    if (v == null) return;
    const x = (v - 1) / 4;
    const val = invert ? 1 - x : x;
    parts.push(val);
    if (val <= 0.25) factors.push(name);
  };
  scale(c.sleepQuality, false, 'Qualidade do sono ruim');
  scale(c.energy, false, 'Pouca disposição');
  scale(c.fatigue, true, 'Fadiga muscular alta');
  scale(c.soreness, true, 'Dor muscular alta');
  scale(c.stress, true, 'Estresse elevado');
  const prev = history.filter((h) => h.date < c.date).slice(-14);
  if (c.rhr != null) {
    const base = prev.map((h) => h.rhr).filter((x): x is number => x != null);
    if (base.length >= 3) {
      const d = c.rhr - mean(base);
      parts.push(d <= 2 ? 1 : d <= 5 ? 0.6 : 0.2);
      if (d > 5) factors.push(`FC de repouso ${Math.round(d)} bpm acima da sua média`);
    }
  }
  if (c.hrv != null) {
    const base = prev.map((h) => h.hrv).filter((x): x is number => x != null);
    if (base.length >= 3) {
      const r = c.hrv / mean(base);
      parts.push(r >= 0.95 ? 1 : r >= 0.85 ? 0.6 : 0.2);
      if (r < 0.85) factors.push('HRV abaixo da sua média');
    }
  }
  if (!parts.length) return null;
  const score = Math.round(mean(parts) * 100);
  const level: ReadinessLevel = score >= 70 ? 'boa' : score >= 50 ? 'moderada' : 'baixa';
  const label = level === 'boa' ? 'Boa recuperação' : level === 'moderada' ? 'Recuperação moderada' : 'Recuperação baixa';
  return { score, level, label, factors };
}
