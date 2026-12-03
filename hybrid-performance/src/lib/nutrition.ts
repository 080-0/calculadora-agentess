import type { Food, FoodItem, MealLog } from '../db/types';

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export function itemFromFood(food: Pick<Food, 'name' | 'kcal' | 'p' | 'c' | 'f'>, grams: number, estimated = true, note?: string): FoodItem {
  const k = grams / 100;
  return { name: food.name, grams: Math.round(grams), kcal: Math.round(food.kcal * k), p: +(food.p * k).toFixed(1), c: +(food.c * k).toFixed(1), f: +(food.f * k).toFixed(1), estimated, note };
}
export function sumItems(items: FoodItem[]) {
  return items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, p: a.p + i.p, c: a.c + i.c, f: a.f + i.f }), { kcal: 0, p: 0, c: 0, f: 0 });
}
export function sumLogs(logs: MealLog[]) { return sumItems(logs.flatMap((l) => l.items)); }
/** Reescala um item mantendo a proporção de macros ao alterar a quantidade. */
export function scaleItem(i: FoodItem, grams: number): FoodItem {
  if (!i.grams) return { ...i, grams };
  const k = grams / i.grams;
  return { ...i, grams, kcal: Math.round(i.kcal * k), p: +(i.p * k).toFixed(1), c: +(i.c * k).toFixed(1), f: +(i.f * k).toFixed(1) };
}

/** Extrai valores nutricionais de um texto de rótulo (OCR). Retorna somente o que foi encontrado. */
export function parseNutritionLabel(text: string) {
  const t = norm(text).replace(/,/g, '.');
  const num = (re: RegExp) => { const m = t.match(re); return m ? parseFloat(m[1]) : null; };
  return {
    portionG: num(/porcao\s*(?:de)?\s*(\d+(?:\.\d+)?)\s*g/),
    kcal: num(/valor energetico[^\d]*(\d+(?:\.\d+)?)\s*kcal/) ?? num(/(\d+(?:\.\d+)?)\s*kcal/),
    carbs: num(/carboidratos?[^\d]*(\d+(?:\.\d+)?)\s*g/),
    protein: num(/proteinas?[^\d]*(\d+(?:\.\d+)?)\s*g/),
    fat: num(/gorduras? totais[^\d]*(\d+(?:\.\d+)?)\s*g/) ?? num(/gorduras?[^\d]*(\d+(?:\.\d+)?)\s*g/),
  };
}
