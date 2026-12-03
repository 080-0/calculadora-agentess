import type { Food } from '../types';
import { TACO, type TacoRow } from './taco';
import { REGIONAL, type RegionalDef } from './regional';

/**
 * Catálogo embutido no app (não fica no banco nem na sincronização):
 * - TACO completa (591 alimentos com valores), com apelidos gerados para frutas e verduras;
 * - base regional Nordeste/Ceará, com valores da TACO ou receitas calculadas a partir dela.
 * Alimentos do banco (padrão do app, cadastrados ou pessoais) continuam existindo e são somados a este catálogo.
 */
const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const base = { createdAt: 0, updatedAt: 0, sync: 1 as const };

const tacoByName = new Map<string, TacoRow>(TACO.map((r) => [r[2], r]));

/** Apelidos simples para itens da TACO: "Banana, prata, crua" → "banana prata". */
function tacoAliases(r: TacoRow): string[] {
  const parts = r[2].split(',').map((x) => strip(x)).filter(Boolean);
  const out = new Set<string>([parts.join(' ')]);
  const RAW = /^(cru|crua|crus|cruas|in natura)$/;
  if ([2, 3, 15].includes(r[1]) && parts.length >= 2 && RAW.test(parts[parts.length - 1])) {
    out.add(parts.slice(0, -1).join(' '));
    if (parts.length === 2) out.add(parts[0]);
  }
  return [...out];
}

type Macro = { kcal: number; p: number; c: number; f: number };
const cache = new Map<string, Macro>();
const defs = new Map(REGIONAL.map((d) => [d.key, d]));

/** Valores por 100 g de um item regional (direto da TACO ou receita). */
function macrosOf(d: RegionalDef, stack: string[] = []): Macro {
  const hit = cache.get(d.key);
  if (hit) return hit;
  if (stack.includes(d.key)) throw new Error(`Receita circular: ${[...stack, d.key].join(' → ')}`);
  let m: Macro;
  if (d.taco) {
    const r = tacoByName.get(d.taco);
    if (!r) throw new Error(`Alimento TACO não encontrado: "${d.taco}" (${d.key})`);
    m = { kcal: r[3], p: r[4], c: r[5], f: r[6] };
  } else {
    const parts = d.recipe ?? [];
    const tot = { kcal: 0, p: 0, c: 0, f: 0 };
    let grams = 0;
    for (const [ref, g] of parts) {
      let per: Macro;
      if (ref.startsWith('@')) {
        const sub = defs.get(ref.slice(1));
        if (!sub) throw new Error(`Ingrediente regional não encontrado: ${ref} (${d.key})`);
        per = macrosOf(sub, [...stack, d.key]);
      } else {
        const r = tacoByName.get(ref);
        if (!r) throw new Error(`Alimento TACO não encontrado: "${ref}" (${d.key})`);
        per = { kcal: r[3], p: r[4], c: r[5], f: r[6] };
      }
      tot.kcal += (per.kcal * g) / 100; tot.p += (per.p * g) / 100; tot.c += (per.c * g) / 100; tot.f += (per.f * g) / 100;
      grams += g;
    }
    const k = grams ? 100 / (grams * (d.yield ?? 1)) : 0;
    m = { kcal: Math.round(tot.kcal * k), p: +(tot.p * k).toFixed(1), c: +(tot.c * k).toFixed(1), f: +(tot.f * k).toFixed(1) };
  }
  cache.set(d.key, m);
  return m;
}

let built: Food[] | null = null;
export function catalogFoods(): Food[] {
  if (built) return built;
  const regional: Food[] = REGIONAL.filter((d) => d.aliases.length).map((d) => ({
    id: `reg:${d.key}`, ...base, name: d.name, aliases: d.aliases, ...macrosOf(d),
    unitName: d.unitName, unitGrams: d.unitGrams, spoon: d.spoon, includes: d.includes, head: d.head,
    source: d.source, tags: d.tags, catalog: 'regional' as const,
  }));
  const taco: Food[] = TACO.map((r) => ({
    id: `taco:${r[0]}`, ...base, name: r[2], aliases: tacoAliases(r), kcal: r[3], p: r[4], c: r[5], f: r[6],
    unitName: 'porção', unitGrams: 100, source: `TACO 4ª ed. (nº ${r[0]})`, tags: r[1] === 13 ? ['preparado'] : undefined, catalog: 'taco' as const,
  }));
  built = [...regional, ...taco];
  return built;
}

/** Todos os alimentos: banco (pessoais, cadastrados e padrão do app) + catálogo embutido. */
export function mergeFoods(dbFoods: Food[]): Food[] {
  return [...dbFoods, ...catalogFoods()];
}
