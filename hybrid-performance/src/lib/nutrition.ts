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

const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  meio: 0.5, meia: 0.5, 'um e meio': 1.5, 'uma e meia': 1.5,
};
const UNIT_GRAMS: { re: RegExp; g: number | null; label: string }[] = [
  { re: /^(kg|quilos?)$/, g: 1000, label: 'kg' },
  { re: /^(g|gr|gramas?)$/, g: 1, label: 'g' },
  { re: /^(ml|mls)$/, g: 1, label: 'ml' },
  { re: /^(l|litros?)$/, g: 1000, label: 'l' },
  { re: /^colher(es)? de sopa$/, g: 15, label: 'colher de sopa' },
  { re: /^colher(es)? de cha$/, g: 5, label: 'colher de chá' },
  { re: /^colher(es)? de servir$/, g: 45, label: 'colher de servir' },
  { re: /^colher(es)?$/, g: 20, label: 'colher' },
  { re: /^conchas?$/, g: 100, label: 'concha' },
  { re: /^xicaras?$/, g: 160, label: 'xícara' },
  { re: /^copos?$/, g: 200, label: 'copo' },
  { re: /^fatias?$/, g: null, label: 'fatia' },
  { re: /^pedac(o|os)$/, g: null, label: 'pedaço' },
  { re: /^(unidades?|un)$/, g: null, label: 'unidade' },
  { re: /^(files?|bifes?)$/, g: null, label: 'filé' },
  { re: /^(scoops?|doses?|medidas?)$/, g: null, label: 'dose' },
  { re: /^(potes?|latas?|saches?|garrafas?)$/, g: null, label: 'unidade' },
  { re: /^pratos?$/, g: null, label: 'prato' },
];
const SIZE: Record<string, number> = { pequeno: 0.65, pequena: 0.65, pequenos: 0.65, pequenas: 0.65, medio: 1, media: 1, medios: 1, medias: 1, grande: 1.4, grandes: 1.4 };
const STOP = /^(hoje|ontem|eu|no|na|almoco|almocei|jantei|comi|tomei|bebi|cafe da manha|lanchei|de|do|da|um pouco|pouco|com)\b\s*/;

export interface ParsedItem extends FoodItem { matched: boolean; raw: string; confidence: 'alta' | 'média' | 'baixa' }

/**
 * Interpreta uma descrição em linguagem natural e sugere itens.
 * Ex.: "Hoje almocei 200 g de arroz, dois pedaços pequenos de frango e cenoura."
 * Todos os valores retornados são ESTIMATIVAS e exigem confirmação do usuário.
 */
export function parseMealText(text: string, foods: Food[]): ParsedItem[] {
  const cleaned = norm(text)
    .replace(/[.;!?]/g, ',')
    .replace(/\b(hoje|ontem)\b/g, '')
    .replace(/\b(almocei|jantei|comi|tomei|bebi|lanchei|no almoco|no jantar|no cafe da manha)\b/g, ',');
  const chunks = cleaned.split(/,|\s\+\s|\se\s(?!meio|meia)|\scom\s/).map((s) => s.trim()).filter(Boolean);
  // aliases ordenados do mais longo para o mais curto (ex.: "arroz integral" antes de "arroz")
  const index = foods.flatMap((f) => [f.name, ...(f.aliases ?? [])].map((a) => ({ a: norm(a), f }))).sort((x, y) => y.a.length - x.a.length);
  const out: ParsedItem[] = [];
  for (let chunk of chunks) {
    while (STOP.test(chunk)) chunk = chunk.replace(STOP, '');
    if (!chunk) continue;
    const hit = index.find(({ a }) => new RegExp(`(^|\\s)${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(chunk));
    // quantidade
    let qty: number | null = null;
    const m = chunk.match(/(\d+(?:[.,]\d+)?)\s*/);
    if (m) qty = parseFloat(m[1].replace(',', '.'));
    else {
      const w = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(chunk));
      if (w) qty = NUMBER_WORDS[w];
    }
    let unitG: number | null | undefined;
    let unitLabel = '';
    const afterNum = chunk.replace(/^.*?(\d+(?:[.,]\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|meio|meia)\s*/, '');
    const unitCandidate = afterNum.split(' de ')[0].replace(/\s+(pequen[oa]s?|medi[oa]s?|grandes?)$/, '').trim();
    for (const u of UNIT_GRAMS) {
      const two = unitCandidate.split(' ').slice(0, 3).join(' ');
      if (u.re.test(two) || u.re.test(unitCandidate.split(' ')[0])) { unitG = u.g; unitLabel = u.label; break; }
    }
    const sizeWord = Object.keys(SIZE).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(chunk));
    const sizeK = sizeWord ? SIZE[sizeWord] : 1;
    if (!hit) {
      out.push({ name: chunk, grams: 0, kcal: 0, p: 0, c: 0, f: 0, estimated: true, matched: false, raw: chunk, confidence: 'baixa', note: 'Alimento não encontrado na base — preencha manualmente.' });
      continue;
    }
    const f = hit.f;
    let grams: number;
    let confidence: ParsedItem['confidence'];
    let note: string;
    if (qty != null && unitG) { grams = qty * unitG; confidence = unitLabel === 'g' || unitLabel === 'ml' ? 'alta' : 'média'; note = `${qty} ${unitLabel}`; }
    else if (qty != null) {
      grams = qty * (f.unitGrams ?? 100) * sizeK; confidence = 'média';
      note = `${qty} ${unitLabel || f.unitName || 'porção'}${sizeWord ? ' ' + sizeWord : ''} ≈ ${Math.round(grams)} g (estimativa)`;
    } else {
      grams = (f.unitGrams && f.unitGrams >= 40 ? f.unitGrams : 100) * sizeK; confidence = 'baixa';
      note = 'Quantidade não informada — porção padrão estimada';
    }
    out.push({ ...itemFromFood(f, grams, true, note), matched: true, raw: chunk, confidence });
  }
  return out;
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
