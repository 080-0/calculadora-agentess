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
  onze: 11, doze: 12, quinze: 15, vinte: 20, meio: 0.5, meia: 0.5, 'um e meio': 1.5, 'uma e meia': 1.5, 'dois e meio': 2.5, 'duas e meia': 2.5,
};
const NUM_WORD_RE = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|');
const QTY_RE = new RegExp(`(^|\\s)(\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?=\\s|$|[a-z])|(?:${NUM_WORD_RE})(?=\\s|$))`);

type SpoonKind = 'sopa' | 'cha' | 'sobremesa' | 'servir';
/** Medidas caseiras. `spoon` = colher; o peso real depende do alimento (ver SPOON_BY_FOOD). */
const UNITS: { re: RegExp; g: number | null; label: string; spoon?: SpoonKind }[] = [
  { re: /^(kg|quilos?)\b/, g: 1000, label: 'kg' },
  { re: /^(g|gr|grs|gramas?)\b/, g: 1, label: 'g' },
  { re: /^(ml|mls)\b/, g: 1, label: 'ml' },
  { re: /^(l|litros?)\b/, g: 1000, label: 'l' },
  { re: /^colher(es|zinhas?)? (de )?sopa\b/, g: 15, label: 'colher de sopa', spoon: 'sopa' },
  { re: /^colher(es|zinhas?)? (de )?(cha|cafe)\b/, g: 5, label: 'colher de chá', spoon: 'cha' },
  { re: /^colher(es|zinhas?)? (de )?sobremesa\b/, g: 10, label: 'colher de sobremesa', spoon: 'sobremesa' },
  { re: /^colher(es)? (de )?servir\b/, g: 45, label: 'colher de servir', spoon: 'servir' },
  { re: /^colher(es|zinhas?)?\b/, g: 15, label: 'colher de sopa', spoon: 'sopa' },
  { re: /^(conchas?)\b/, g: 100, label: 'concha' },
  { re: /^(escumadeiras?)\b/, g: 90, label: 'escumadeira' },
  { re: /^(pegadores?)\b/, g: 110, label: 'pegador' },
  { re: /^(xicaras?|xic)\b/, g: 160, label: 'xícara' },
  { re: /^(copos?)\b/, g: 200, label: 'copo' },
  { re: /^(fatias?)\b/, g: null, label: 'fatia' },
  { re: /^(pedac(o|os|inhos?))\b/, g: null, label: 'pedaço' },
  { re: /^(unidades?|un)\b/, g: null, label: 'unidade' },
  { re: /^(files?|bifes?)\b/, g: null, label: 'filé' },
  { re: /^(scoops?|doses?|medidas?)\b/, g: null, label: 'dose' },
  { re: /^(potes?)\b/, g: null, label: 'pote' },
  { re: /^(latas?|latinhas?)\b/, g: null, label: 'lata' },
  { re: /^(saches?)\b/, g: null, label: 'sachê' },
  { re: /^(garrafas?|long necks?)\b/, g: null, label: 'garrafa' },
  { re: /^(tacas?)\b/, g: null, label: 'taça' },
  { re: /^(bolas?)\b/, g: null, label: 'bola' },
  { re: /^(tigelas?)\b/, g: null, label: 'tigela' },
  { re: /^(porc(ao|oes))\b/, g: null, label: 'porção' },
  { re: /^(pratos?)\b/, g: null, label: 'prato' },
];
/**
 * Peso aproximado (g) de 1 colher CHEIA por alimento — referências de medidas caseiras
 * (Pinheiro et al., "Tabela para avaliação de consumo alimentar em medidas caseiras"; TACO/IBGE POF).
 * Chave = nome normalizado do alimento na base. Valores são ESTIMATIVAS.
 */
const SPOON_BY_FOOD: Record<string, Partial<Record<SpoonKind, number>>> = {
  'arroz branco cozido': { sopa: 25, servir: 45 },
  'arroz integral cozido': { sopa: 20, servir: 45 },
  'feijao carioca cozido': { sopa: 20, servir: 50 },
  'feijao preto cozido': { sopa: 20, servir: 50 },
  'peito de frango grelhado': { sopa: 20, servir: 45 },
  'frango desfiado': { sopa: 20, servir: 45 },
  'carne bovina magra grelhada (patinho)': { sopa: 20, servir: 45 },
  'carne moida refogada': { sopa: 20, servir: 45 },
  'cuscuz de milho cozido': { sopa: 20, servir: 50 },
  'goma de tapioca': { sopa: 15 },
  'macarrao cozido': { sopa: 25, servir: 50 },
  'pure de batata': { sopa: 30, servir: 60 },
  'batata inglesa cozida': { sopa: 30, servir: 60 },
  'batata-doce cozida': { sopa: 30, servir: 60 },
  'mandioca cozida': { sopa: 30, servir: 60 },
  'aveia em flocos': { sopa: 15, cha: 4, sobremesa: 10 },
  'farofa': { sopa: 16 },
  'farinha de mandioca': { sopa: 16 },
  'granola': { sopa: 12 },
  'acucar': { sopa: 18, cha: 5, sobremesa: 10 },
  'mel': { sopa: 20, cha: 7, sobremesa: 12 },
  'azeite de oliva': { sopa: 8, cha: 3, sobremesa: 5 },
  'pasta de amendoim integral': { sopa: 15, cha: 5, sobremesa: 10 },
  'abacate': { sopa: 30 },
  'legumes cozidos (mix)': { sopa: 20, servir: 40 },
  'cenoura': { sopa: 12, servir: 30 },
  'abobrinha cozida': { sopa: 30, servir: 50 },
  'brocolis cozido': { sopa: 15, servir: 40 },
  'lentilha cozida': { sopa: 20, servir: 50 },
  'grao-de-bico cozido': { sopa: 22, servir: 50 },
  'ovo mexido': { sopa: 25, servir: 50 },
  'whey protein': { sopa: 10 },
  'leite em po': { sopa: 16, cha: 5 },
  'requeijao light': { sopa: 30, cha: 10 },
  'creme de ricota': { sopa: 30, cha: 10 },
  'manteiga': { sopa: 20, cha: 5 },
  'chia': { sopa: 10, cha: 4 },
  'quinoa cozida': { sopa: 20, servir: 45 },
  'iogurte natural zero lactose': { sopa: 20 },
  'queijo cottage': { sopa: 25 },
  'cebola': { sopa: 15 },
  'milho verde': { sopa: 20, servir: 45 },
  'beterraba cozida': { sopa: 20, servir: 45 },
  'abobora cozida': { sopa: 30, servir: 60 },
  'chuchu cozido': { sopa: 25, servir: 50 },
  'couve refogada': { sopa: 20, servir: 40 },
  'doce de leite': { sopa: 20, cha: 7, sobremesa: 12 },
  'creme de avela': { sopa: 20, cha: 7, sobremesa: 12 },
  'estrogonofe de frango': { sopa: 25, servir: 60 },
  'feijoada': { sopa: 20, servir: 60 },
  'acai na tigela': { sopa: 20 },
  'sorvete': { sopa: 20 },
  'leite com achocolatado': { sopa: 20 },
  'mingau de aveia': { sopa: 20 },
};
/** Fator para colher rasa/cheia/generosa. */
const SPOON_FILL: [RegExp, number, string][] = [
  [/\brasas?\b/, 0.65, 'rasa'],
  [/\b(bem cheias?|generosas?|transbordando)\b/, 1.3, 'bem cheia'],
  [/\bcheias?\b/, 1, 'cheia'],
];
const SIZE: Record<string, number> = { pequeno: 0.65, pequena: 0.65, pequenos: 0.65, pequenas: 0.65, medio: 1, media: 1, medios: 1, medias: 1, grande: 1.4, grandes: 1.4 };
const STOP = /^(hoje|ontem|eu|no|na|almoco|almocei|jantei|comi|tomei|bebi|cafe da manha|lanchei|de|do|da|um pouco|pouco|com|mais|tambem|e)\b\s*/;

function parseQty(tok: string): number {
  if (tok.includes('/')) { const [a, b] = tok.split('/').map((x) => parseFloat(x)); return b ? a / b : a; }
  if (/^\d/.test(tok)) return parseFloat(tok.replace(',', '.'));
  return NUMBER_WORDS[tok] ?? 1;
}
/** "colher de sopa" → "colheres de sopa" quando a quantidade é > 1. */
function plural(label: string, q: number) {
  if (q <= 1) return label;
  const [w, ...r] = label.split(' ');
  const pw = /r$|z$/.test(w) ? w + 'es' : /l$/.test(w) ? w.slice(0, -1) + 'is' : /[aeiouáéíóú]$/.test(w) ? w + 's' : w;
  return [pw, ...r].join(' ');
}
/** Singular aproximado em português ("pães de queijo" → "pao de queijo", "ovos" → "ovo"). */
const singular = (t: string) => t.split(' ').map((w) => (w.length <= 3 ? w : w.replace(/(oes|aes)$/, 'ao').replace(/ns$/, 'm').replace(/([^s])s$/, '$1'))).join(' ');
/** Distância de edição (Levenshtein) — tolera erros de digitação ("frnago", "brocolis"). */
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // letras trocadas
  }
  return d[a.length][b.length];
}
/** Procura o alimento mais parecido quando não há correspondência exata (só nomes com 5+ letras). */
function fuzzyFind<T extends { a: string }>(index: T[], text: string): T | undefined {
  const words = text.split(' ').filter((w) => !/^(de|do|da|com|e|\d.*)$/.test(w));
  let best: { e: T; d: number } | undefined;
  for (const e of index) {
    if (e.a.length < 5) continue;
    const n = e.a.split(' ').length;
    for (let i = 0; i + n <= words.length; i++) {
      const cand = words.slice(i, i + n).join(' ');
      const d = lev(cand, e.a);
      const tol = e.a.length >= 9 ? 2 : 1;
      if (d <= tol && (!best || d < best.d || (d === best.d && e.a.length > best.e.a.length))) best = { e, d };
    }
  }
  return best?.e;
}
const fmtQty = (q: number) => (q === 0.5 ? 'meia' : String(+q.toFixed(2)).replace('.', ','));

export interface ParsedItem extends FoodItem { matched: boolean; raw: string; confidence: 'alta' | 'média' | 'baixa' }

/**
 * Interpreta uma descrição em linguagem natural e sugere itens.
 * Ex.: "Hoje almocei 200 g de arroz, dois pedaços pequenos de frango e cenoura."
 *      "comi 3 colheres de arroz e 100g de frango" (colher de arroz ≈ 25 g)
 * Todos os valores retornados são ESTIMATIVAS e exigem confirmação do usuário.
 */
export function parseMealText(text: string, foods: Food[]): ParsedItem[] {
  const cleaned = norm(text)
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[.;!?](?!\d)/g, ',')
    .replace(/\b(hoje|ontem)\b/g, '')
    .replace(/\b(almocei|jantei|comi|tomei|bebi|lanchei|no almoco|no jantar|no cafe da manha|no lanche)\b/g, ',');
  // aliases ordenados do mais longo para o mais curto (ex.: "arroz integral" antes de "arroz")
  const index = foods.flatMap((f) => [f.name, ...(f.aliases ?? [])].map((a) => ({ a: norm(a), f }))).sort((x, y) => y.a.length - x.a.length);
  // nomes com "com"/"e" ("café com leite", "bolacha de água e sal") não podem ser quebrados em dois itens
  let protectedText = cleaned;
  for (const { a } of index) {
    if (!/\s(com|e)\s/.test(a)) continue;
    const re = new RegExp(a.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (w.length > 3 ? '(?:s|es)?' : '')).join('\\s'), 'g');
    protectedText = protectedText.replace(re, (m) => m.replace(/\s(com|e)\s/g, '~$1~'));
  }
  const chunks = protectedText.split(/,|\s\+\s|\se\s(?!meio|meia)|\scom\s|\smais\s/).map((s) => s.replace(/~/g, ' ').trim()).filter(Boolean);
  const out: ParsedItem[] = [];
  for (let chunk of chunks) {
    while (STOP.test(chunk)) chunk = chunk.replace(STOP, '');
    if (!chunk) continue;
    // quantidade e unidade (a unidade vem logo depois do número: "3 colheres de sopa de arroz", "100g de frango")
    let qty: number | null = null;
    let unit: (typeof UNITS)[number] | undefined;
    let rest = chunk;
    const qm = chunk.match(QTY_RE);
    if (qm) {
      qty = parseQty(qm[2]);
      rest = chunk.slice((qm.index ?? 0) + qm[0].length).trim();
      unit = UNITS.find((u) => u.re.test(rest));
    }
    const fill = SPOON_FILL.find(([re]) => re.test(chunk));
    // procura o alimento no texto sem a parte de quantidade/unidade (evita "colher de sopa" casar com "sopa")
    const unitText = unit ? (rest.match(unit.re)?.[0] ?? '') : '';
    const foodText = unit ? (chunk.slice(0, qm!.index ?? 0) + ' ' + rest.slice(unitText.length)).trim() : chunk;
    const has = (t: string, a: string) => new RegExp(`(^|\\s)${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(t);
    const sing = singular(foodText);
    const hit = index.find(({ a }) => has(foodText, a) || has(sing, a) || has(sing, singular(a))) ?? index.find(({ a }) => has(chunk, a)) ?? fuzzyFind(index, sing);
    const sizeWord = Object.keys(SIZE).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(chunk));
    const sizeK = sizeWord ? SIZE[sizeWord] : 1;
    if (!hit) {
      const name = foodText.replace(/^(de|do|da)\s+/, '').trim() || chunk;
      out.push({ name, grams: 0, kcal: 0, p: 0, c: 0, f: 0, estimated: true, matched: false, raw: chunk, confidence: 'baixa', note: 'Alimento não encontrado na base — preencha manualmente.' });
      continue;
    }
    const f = hit.f;
    let grams: number;
    let confidence: ParsedItem['confidence'];
    let note: string;
    if (qty != null && unit?.spoon) {
      const specific = SPOON_BY_FOOD[norm(f.name)]?.[unit.spoon];
      const fillK = fill ? fill[1] : 1;
      const per = (specific ?? unit.g!) * fillK;
      grams = qty * per;
      confidence = specific ? 'média' : 'baixa';
      note = `${fmtQty(qty)} ${plural(unit.label, qty)}${fill ? ' ' + plural(fill[2], qty) : ''} ≈ ${Math.round(per)} g cada${specific ? '' : ' (medida genérica)'}`;
    } else if (qty != null && unit?.g) {
      grams = qty * unit.g;
      confidence = ['g', 'ml', 'kg', 'l'].includes(unit.label) ? 'alta' : 'média';
      note = confidence === 'alta' ? `${fmtQty(qty)} ${unit.label}` : `${fmtQty(qty)} ${plural(unit.label, qty)} ≈ ${Math.round(unit.g)} g cada (estimativa)`;
    } else if (qty != null) {
      grams = qty * (f.unitGrams ?? 100) * sizeK; confidence = 'média';
      note = `${fmtQty(qty)} ${plural(unit?.label || f.unitName || 'porção', qty)}${sizeWord ? ' ' + sizeWord : ''} ≈ ${Math.round(grams)} g (estimativa)`;
    } else {
      const spoonUnit = /colher/.test(f.unitName ?? '');
      grams = (spoonUnit && f.unitGrams ? f.unitGrams * 2 : f.unitGrams && f.unitGrams >= 40 ? f.unitGrams : 100) * sizeK; confidence = 'baixa';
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
