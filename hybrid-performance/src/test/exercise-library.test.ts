import { describe, it, expect } from 'vitest';
import { matchExercise, exerciseTokens, exerciseVisual, suggestExercises, library } from '../lib/exercise-library';
import { EXERCISE_SEED } from '../db/seed';

const id = (n: string) => matchExercise(n)?.id ?? null;

describe('biblioteca de exercícios: associação automática', () => {
  it('reconhece nomes em português e inglês (exemplos pedidos)', () => {
    expect(id('Puxada frontal')).toBe('wide-grip-lat-pull-down');
    expect(id('Lat Pulldown')).toBe('wide-grip-lat-pull-down');
    expect(id('Remada baixa')).toBe('seated-cable-rows');
    expect(id('Seated Cable Row')).toBe('seated-cable-rows');
    expect(id('Rosca martelo')).toBe('biceps-hammer-curl-with-dumbbell');
    expect(id('Hammer Curl')).toBe('biceps-hammer-curl-with-dumbbell');
    expect(id('Rosca Scott')).toBe('preacher-curl-with-barbell');
    expect(id('Preacher Curl')).toBe('preacher-curl-with-barbell');
    expect(id('Cadeira extensora')).toBe('leg-extensions');
    expect(id('Leg Extension')).toBe('leg-extensions');
    expect(id('Mesa flexora')).toBe('lying-leg-curl-machine');
    expect(id('Lying Leg Curl')).toBe('lying-leg-curl-machine');
    expect(id('Elevação pélvica')).toBe('x-hip-thrust');
    expect(id('Hip Thrust')).toBe('x-hip-thrust');
    expect(id('Agachamento livre')).toBe('barbell-squat');
    expect(id('Barbell Squat')).toBe('barbell-squat');
    expect(id('Desenvolvimento Arnold')).toBe('arnold-press');
    expect(id('Arnold Press')).toBe('arnold-press');
  });

  it('aceita abreviações, acentos, plural e equipamento implícito', () => {
    expect(id('SUPINO RETO C/ HALTERES')).toBe('bench-press-dumbbell');
    expect(id('Rosca martelo com halteres')).toBe('biceps-hammer-curl-with-dumbbell');
    expect(id('Leg Press 45°')).toBe('leg-press');
    expect(id('Puxada frontal aberta na polia')).toBe('wide-grip-lat-pull-down');
    expect(id('tríceps na corda')).toBe('triceps-pushdown-with-rope-and-cable');
    expect(id('Elevações laterais com halteres')).toBe('lateral-dumbbell-raises');
  });

  it('diferencia pegada, equipamento e posição', () => {
    expect(id('Puxada supinada')).toBe('underhand-pull-down');
    expect(id('Puxada com triângulo')).toBe('v-bar-pull-down');
    expect(id('Cadeira flexora')).toBe('seated-leg-curl');
    expect(id('Rosca martelo na polia')).toBe('hammer-curls-with-rope-and-cable');
    expect(id('Supino inclinado com halteres')).toBe('dumbbell-incline-bench-press');
    expect(id('Supino inclinado com barra')).toBe('incline-bench-press');
    expect(id('Supino declinado')).toBe('decline-barbell-bench-press');
    expect(id('Stiff com halteres')).toBe('dumbbell-dead-lifts');
    expect(id('Stiff')).toBe('romanian-dead-lift');
    expect(id('Crossover na polia baixa')).toBe('x-crossover-baixo');
    expect(id('Crossover na polia alta')).toBe('cable-crossover');
  });

  it('não associa automaticamente quando há dúvida', () => {
    expect(id('Elevação lateral na polia baixa')).toBe('x-elevacao-lateral-polia');
    expect(id('Rosca martelo no banco inclinado')).toBeNull();
    expect(id('Supino')).toBe('bench-press');
    expect(id('Exercício inventado XYZ')).toBeNull();
    expect(id('Agachamento hack com halteres')).toBeNull();
    expect(id('')).toBeNull();
  });

  it('todos os exercícios do treino padrão recebem imagem correta ou ficam sem associação', () => {
    const expected: Record<string, string | null> = {
      agachamento: 'barbell-squat', legpress: 'leg-press', stiff: 'dumbbell-dead-lifts', extensora: 'leg-extensions',
      flexora: 'lying-leg-curl-machine', panturrilha: 'seated-calf-raise-using-machine', abdpolia: 'x-abdominal-polia',
      supinoinclhalter: 'dumbbell-incline-bench-press', supinomaquina: 'machine-bench-press', crossalta: 'cable-crossover',
      arnold: 'arnold-press', elevlatpolia: 'x-elevacao-lateral-polia', tricepscorda: 'triceps-pushdown-with-rope-and-cable',
      tricepsfrances: 'x-triceps-frances-polia', puxada: 'wide-grip-lat-pull-down', remadaarticulada: 'x-remada-articulada',
      remadabaixa: 'seated-cable-rows', pullover: 'straight-arm-push-down', facepull: 'x-face-pull', scott: 'preacher-curl-with-barbell',
      roscainclinado: 'alternating-incline-curl-with-dumbbell', supinoretohalter: 'bench-press-dumbbell', crossbaixa: 'x-crossover-baixo',
      pulleyart: 'x-pulley-articulado', remadaunilateral: 'x-remada-unilateral', elevlathalter: 'lateral-dumbbell-raises',
      martelo: 'biceps-hammer-curl-with-dumbbell', tricepsbarra: 'triceps-pushdown-with-cable', abdreverso: 'bent-knee-hip-raise',
    };
    for (const s of EXERCISE_SEED) expect([s.name, id(s.name)]).toEqual([s.name, expected[s.key]]);
  });

  it('tokens canônicos', () => {
    expect(exerciseTokens('Rosca direta c/ halteres em pé').sort()).toEqual(['direta', 'empe', 'halter', 'rosca']);
  });

  it('prioridade: foto própria > escolha manual > automático; null desliga', () => {
    expect(exerciseVisual({ name: 'Puxada frontal' }).entry?.id).toBe('wide-grip-lat-pull-down');
    expect(exerciseVisual({ name: 'Puxada frontal' }).auto).toBe(true);
    expect(exerciseVisual({ name: 'Puxada frontal', libraryId: 'v-bar-pull-down' }).entry?.id).toBe('v-bar-pull-down');
    expect(exerciseVisual({ name: 'Puxada frontal', libraryId: null }).entry).toBeUndefined();
    expect(exerciseVisual({ name: 'Puxada frontal', image: 'data:x' }).custom).toBe('data:x');
  });

  it('sugestões para escolha manual', () => {
    const s = suggestExercises('Elevação lateral na polia baixa', { withImage: true });
    expect(s.map((e) => e.id)).toContain('lateral-dumbbell-raises');
  });

  it('cada exercício com ilustração tem os arquivos WebP', () => {
    const files = new Set(Object.keys(import.meta.glob('../../public/exercises/*.webp')).map((k) => k.split('/').pop()));
    for (const e of library().filter((x) => x.hasImage)) {
      for (const f of [`${e.id}-t.webp`, `${e.id}-1.webp`, `${e.id}-2.webp`]) expect([f, files.has(f)]).toEqual([f, true]);
    }
    expect(files.size).toBe(library().filter((x) => x.hasImage).length * 3);
  });

  it('nenhum apelido é ambíguo entre dois exercícios', () => {
    const seen = new Map<string, string>();
    const dup: string[] = [];
    for (const e of library()) for (const a of e.aliasTokens) {
      const k = [...a].sort().join(' ');
      const o = seen.get(k);
      if (o && o !== e.id) dup.push(`${k}: ${o} / ${e.id}`);
      seen.set(k, e.id);
    }
    expect(dup).toEqual([]);
  });
});
