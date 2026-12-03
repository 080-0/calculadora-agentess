import { describe, it, expect } from 'vitest';
import { plannedForDate, dayStatus, doneForDate } from '../lib/plan';
import { parseDuration, fmtPace, weekStart, addDays } from '../lib/date';
import { paceOf, raceRecords } from '../lib/sports';
import { parseNutritionLabel } from '../lib/nutrition';
import { parseMealText } from '../lib/interpreter';
import { answer, guessMealName, totalOf } from '../lib/diet-chat';
import { computeReadiness } from '../lib/readiness';
import { parseGPX, parseTCX, parseCSV, parseActivityText, parseFIT } from '../lib/importers';
import { FOOD_SEED } from '../db/foods';
import type { PlanSlot, PlanOverride, Activity, Food, Checkin } from '../db/types';

const base = { createdAt: 0, updatedAt: 0, sync: 0 as const };
const slot = (id: string, weekday: number, kind: PlanSlot['kind'], extra: Partial<PlanSlot> = {}): PlanSlot => ({ id, ...base, weekday, time: '05:00', period: 'manhã', kind, label: kind, templateId: null, optional: false, validFrom: '2000-01-01', validTo: null, ...extra });

describe('planejamento', () => {
  // 2026-12-01 é terça-feira
  const slots = [slot('run', 2, 'run'), slot('b', 2, 'strength'), slot('old', 3, 'run', { validTo: '2026-11-30' })];
  it('lista os treinos do dia respeitando a vigência', () => {
    expect(plannedForDate('2026-12-01', slots, []).map((p) => p.slotId).sort()).toEqual(['b', 'run']);
    expect(plannedForDate('2026-12-02', slots, [])).toHaveLength(0);
    expect(plannedForDate('2026-11-25', slots, [])).toHaveLength(1);
  });
  it('reprogramação move o treino para outra data', () => {
    const ov: PlanOverride[] = [{ id: 'o', ...base, date: '2026-12-01', slotId: 'run', action: 'move', toDate: '2026-12-02' }];
    expect(plannedForDate('2026-12-01', slots, ov).map((p) => p.slotId)).toEqual(['b']);
    expect(plannedForDate('2026-12-02', slots, ov)[0].movedFrom).toBe('2026-12-01');
  });
  it('status do dia: concluído, parcial, não realizado, futuro e descanso', () => {
    const planned = plannedForDate('2026-12-01', slots, []);
    const run: Activity = { id: 'r', ...base, date: '2026-12-01', sport: 'run', subtype: 'Rodagem', durationSec: 1800, distanceKm: 5, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, rpe: null };
    expect(dayStatus('2026-12-01', planned, [], '2026-12-03')).toBe('missed');
    expect(dayStatus('2026-12-01', planned, doneForDate('2026-12-01', [], [run]), '2026-12-03')).toBe('partial');
    expect(dayStatus('2026-12-01', planned, [{ kind: 'run', label: '', id: '1', type: 'activity' }, { kind: 'strength', label: '', id: '2', type: 'workout' }], '2026-12-03')).toBe('done');
    expect(dayStatus('2026-12-08', planned, [], '2026-12-03')).toBe('future');
    expect(dayStatus('2026-12-02', [], [], '2026-12-03')).toBe('rest');
  });
  it('semana começa na segunda', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('corrida', () => {
  it('converte tempo e calcula pace', () => {
    expect(parseDuration('25:30')).toBe(1530);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('45')).toBe(2700);
    expect(parseDuration('abc')).toBeNull();
    expect(fmtPace(paceOf({ durationSec: 1500, distanceKm: 5 }))).toBe('5:00');
  });
  it('recordes só com distância compatível', () => {
    const r = (km: number, sec: number): Activity => ({ id: String(km + sec), ...base, date: '2026-01-01', sport: 'run', subtype: '', durationSec: sec, distanceKm: km, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, rpe: null });
    const rec = raceRecords([r(5.02, 1500), r(5, 1450), r(8, 2400)]);
    expect(rec[0].best?.durationSec).toBe(1450);
    expect(rec[1].best).toBeNull();
  });
});

describe('nutrição', () => {
  const foods = FOOD_SEED.map((f, i) => ({ id: String(i), ...base, ...f })) as Food[];
  it('interpreta linguagem natural com estimativas', () => {
    const items = parseMealText('Hoje almocei 200 g de arroz, dois pedaços pequenos de frango e cenoura.', foods);
    expect(items).toHaveLength(3);
    expect(items[0].name).toMatch(/Arroz/);
    expect(items[0].grams).toBe(200);
    expect(items[0].confidence).toBe('alta');
    expect(items[1].name).toMatch(/frango/i);
    expect(items[1].grams).toBe(Math.round(2 * 80 * 0.65));
    expect(items[2].confidence).toBe('baixa');
    expect(items.every((i) => i.estimated)).toBe(true);
  });
  it('sinaliza alimentos desconhecidos sem inventar valores', () => {
    const items = parseMealText('comi 100 g de jaca', foods);
    expect(items[0].matched).toBe(false);
    expect(items[0].kcal).toBe(0);
  });
  it('converte colheres em gramas conforme o alimento', () => {
    const items = parseMealText('comi 3 colheres de arroz e 100g de frango', foods);
    expect(items.map((i) => [i.name, i.grams])).toEqual([['Arroz branco cozido', 75], ['Peito de frango grelhado', 100]]);
    expect(items[0].kcal).toBe(96);
    expect(items[1].confidence).toBe('alta');
  });
  it('entende colher de sopa/chá, rasa/cheia, frações e números por extenso', () => {
    const g = (t: string) => parseMealText(t, foods).map((i) => i.grams);
    expect(g('2 colheres de sopa de pasta de amendoim')).toEqual([30]);
    expect(g('meia colher de chá de açúcar')).toEqual([3]);
    expect(g('duas colheres rasas de aveia')).toEqual([20]);
    expect(g('4 colheres de sopa cheias de arroz')).toEqual([100]);
    expect(g('1,5 colher de azeite')).toEqual([12]);
    expect(g('2 colheres de servir de arroz')).toEqual([90]);
    expect(g('1/2 xícara de quinoa')).toEqual([80]);
    expect(parseMealText('2 pães de queijo', foods)[0].name).toBe('Pão de queijo');
  });
  it('assistente de calorias responde refeição, resumo e ajuda', () => {
    const r = answer('Almocei 3 colheres de arroz e 100 g de frango', foods, '12:30');
    expect(r.kind).toBe('meal');
    if (r.kind === 'meal') { expect(totalOf(r.items).kcal).toBe(255); expect(r.mealName).toBe('Almoço'); expect(r.items.every((i) => i.matched)).toBe(true); }
    const q = answer('quantas calorias tem 2 ovos?', foods, '08:00');
    expect(q.kind === 'meal' && q.items.map((i) => i.grams)).toEqual([100]);
    expect(answer('quanto falta hoje?', foods, '10:00').kind).toBe('summary');
    expect(answer('oi', foods, '10:00').kind).toBe('help');
    const u = answer('comi 100 g de jaca', foods, '16:00');
    expect(u.kind === 'meal' && u.items.filter((i) => !i.matched).map((i) => i.name)).toEqual(['jaca']);
    expect(guessMealName('2 ovos', '07:10')).toBe('Café da manhã');
  });
  it('reconhece alimentos do dia a dia, nomes compostos e erros de digitação', () => {
    const names = (t: string) => parseMealText(t, foods).map((i) => i.name);
    expect(names('comi uma coxinha de frango')).toEqual(['Coxinha de frango']);
    expect(names('2 coxinhas e uma coca')).toEqual(['Coxinha de frango', 'Refrigerante']);
    expect(names('um café com leite e 2 pães de queijo')).toEqual(['Café com leite', 'Pão de queijo']);
    expect(names('3 bolachas de água e sal')).toEqual(['Biscoito cream cracker']);
    expect(names('150g de frnago')).toEqual(['Peito de frango grelhado']);
    expect(names('x-salada e batata frita')).toEqual(['Hambúrguer (sanduíche)', 'Batata frita']);
    expect(parseMealText('2 fatias de pizza', foods)[0].grams).toBe(220);
    expect(parseMealText('granola', foods)[0].grams).toBe(24);
  });
  it('lê valores de rótulo', () => {
    const r = parseNutritionLabel('INFORMAÇÃO NUTRICIONAL Porção de 30 g Valor energético 120 kcal Carboidratos 3,5 g Proteínas 22 g Gorduras totais 1,8 g');
    expect(r).toEqual({ portionG: 30, kcal: 120, carbs: 3.5, protein: 22, fat: 1.8 });
  });
});

describe('prontidão', () => {
  const ck = (p: Partial<Checkin>): Checkin => ({ id: 'c', ...base, date: '2026-12-03', sleepHours: null, sleepQuality: null, energy: null, fatigue: null, soreness: null, stress: null, rhr: null, hrv: null, ...p });
  it('classifica boa, moderada e baixa', () => {
    expect(computeReadiness(ck({ sleepHours: 8, sleepQuality: 5, energy: 5, fatigue: 1, soreness: 1, stress: 1 }))!.level).toBe('boa');
    expect(computeReadiness(ck({ sleepHours: 5, sleepQuality: 1, energy: 1, fatigue: 5, soreness: 5, stress: 5 }))!.level).toBe('baixa');
    expect(computeReadiness(undefined)).toBeNull();
  });
});

describe('importação', () => {
  it('GPX: distância, duração, FC e elevação', () => {
    const gpx = `<?xml version="1.0"?><gpx xmlns:gpxtpx="x"><trk><name>Corrida</name><trkseg>
      <trkpt lat="-23.0" lon="-46.0"><ele>10</ele><time>2026-12-01T08:30:00Z</time><extensions><gpxtpx:hr>140</gpxtpx:hr></extensions></trkpt>
      <trkpt lat="-23.009" lon="-46.0"><ele>15</ele><time>2026-12-01T08:35:00Z</time><extensions><gpxtpx:hr>150</gpxtpx:hr></extensions></trkpt>
    </trkseg></trk></gpx>`;
    const r = parseGPX(gpx);
    expect(r.distanceKm).toBeCloseTo(1.0, 1);
    expect(r.durationSec).toBe(300);
    expect(r.avgHr).toBe(145);
    expect(r.maxHr).toBe(150);
    expect(r.elevationM).toBe(5);
    expect(r.calories).toBeNull();
  });
  it('TCX: resumo das voltas', () => {
    const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Id>2026-12-01T08:30:00Z</Id>
      <Lap StartTime="2026-12-01T08:30:00Z"><TotalTimeSeconds>1500</TotalTimeSeconds><DistanceMeters>5000</DistanceMeters><Calories>350</Calories>
      <AverageHeartRateBpm><Value>150</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>170</Value></MaximumHeartRateBpm></Lap></Activity></Activities></TrainingCenterDatabase>`;
    const r = parseTCX(tcx);
    expect(r).toMatchObject({ distanceKm: 5, durationSec: 1500, calories: 350, avgHr: 150, maxHr: 170, sportHint: 'Running' });
  });
  it('CSV com separador ; e datas brasileiras', () => {
    const rows = parseCSV('Data;Distância;Tempo;FC Média;Calorias\n01/12/2026 06:00;5,02;00:25:30;151;380\n03/12/2026;10;0:52:10;--;');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: '2026-12-01', distanceKm: 5.02, durationSec: 1530, avgHr: 151, calories: 380 });
    expect(rows[1].avgHr).toBeNull();
  });
  it('texto de print: extrai apenas o que existe', () => {
    const r = parseActivityText('Corrida matinal\n10,02 km\nTempo 52:31\nFC média 152 bpm\n640 kcal');
    expect(r.distanceKm).toBe(10.02);
    expect(r.durationSec).toBe(3151);
    expect(r.avgHr).toBe(152);
    expect(r.calories).toBe(640);
    expect(r.maxHr).toBeNull();
  });
  it('FIT: lê a mensagem de sessão', () => {
    // monta um FIT mínimo: header 14 bytes + definição + dados da mensagem session (18)
    const fields: [number, number, number, number][] = [[2, 4, 0x86, 1101200000], [8, 4, 0x86, 1530000], [9, 4, 0x86, 502000], [11, 2, 0x84, 380], [16, 1, 0x02, 151], [17, 1, 0x02, 175], [5, 1, 0x00, 1]];
    const def = [0x40, 0, 0, 18, 0, fields.length, ...fields.flatMap(([n, s, b]) => [n, s, b])];
    const data: number[] = [0x00];
    for (const [, s, , v] of fields) for (let i = 0; i < s; i++) data.push((v >> (8 * i)) & 0xff);
    const body = [...def, ...data];
    const buf = new ArrayBuffer(14 + body.length + 2);
    const dv = new DataView(buf);
    dv.setUint8(0, 14); dv.setUint8(1, 0x10); dv.setUint16(2, 2100, true); dv.setUint32(4, body.length, true);
    '.FIT'.split('').forEach((c, i) => dv.setUint8(8 + i, c.charCodeAt(0)));
    body.forEach((b, i) => dv.setUint8(14 + i, b));
    const r = parseFIT(buf);
    expect(r).toMatchObject({ durationSec: 1530, distanceKm: 5.02, calories: 380, avgHr: 151, maxHr: 175, sportHint: 'running' });
  });
});
