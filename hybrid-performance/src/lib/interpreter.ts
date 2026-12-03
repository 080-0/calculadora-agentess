import Fuse from 'fuse.js';
import type { Food, FoodItem } from '../db/types';
import { itemFromFood, norm } from './nutrition';

/**
 * Interpretador nutricional LOCAL (roda no aparelho, offline, sem custo).
 *
 * Etapas: normalização → dicionário regional → proteção de nomes compostos ("pão com ovo") →
 * divisão em itens (vírgula, "e", "com", "mais" e quantidades soltas: "1 espeto de frango 1 de carne") →
 * quantidade + medida caseira → alimento (nome exato, sinônimo, plural, forma de preparo, contexto herdado,
 * busca aproximada com Fuse.js) → gramas e macros. Nada é ignorado: o que não for encontrado volta marcado.
 */

export interface ParsedItem extends FoodItem {
  matched: boolean;
  raw: string;
  confidence: 'alta' | 'média' | 'baixa';
  foodId?: string;
  /** quantidade dita pelo usuário e a medida (para correções do tipo "na verdade foram dois") */
  qty?: number | null;
  unit?: string;
  /** já faz parte do prato anterior ("pratinho com arroz") — mostrado, mas não soma */
  included?: boolean;
  prep?: string;
  /** nome/sinônimo da base que casou com o texto (usado para "lembrar como meu…") */
  alias?: string;
}

// ───────────────────────── números ─────────────────────────
const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, quinze: 15, vinte: 20, meio: 0.5, meia: 0.5, 'um e meio': 1.5, 'uma e meia': 1.5, 'dois e meio': 2.5, 'duas e meia': 2.5,
  'um quarto': 0.25, 'um terco': 1 / 3,
};
const NUM_WORDS_SORTED = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length);
const QTY_TOKEN = new RegExp(`(^|\\s)(\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?=\\s|$|[a-z])|(?:${NUM_WORDS_SORTED.join('|')})(?=\\s|$))`, 'g');
const isQtyToken = (t: string) => /^\d/.test(t) || t in NUMBER_WORDS;

function parseQty(tok: string): number {
  if (tok.includes('/')) { const [a, b] = tok.split('/').map((x) => parseFloat(x)); return b ? a / b : a; }
  if (/^\d/.test(tok)) return parseFloat(tok.replace(',', '.'));
  return NUMBER_WORDS[tok] ?? 1;
}
/** Primeira quantidade do trecho, ignorando "baião de dois" (número depois de "de"). */
function findQty(s: string): { qty: number; index: number; length: number } | null {
  QTY_TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = QTY_TOKEN.exec(s))) {
    const before = s.slice(0, m.index).trim();
    if (/^[a-z]/.test(m[2]) && /\b(de|do|da)$/.test(before)) continue;
    return { qty: parseQty(m[2]), index: m.index, length: m[0].length };
  }
  return null;
}
export const fmtQty = (q: number) => (q === 0.5 ? '½' : q === 0.25 ? '¼' : String(+q.toFixed(2)).replace('.', ','));

// ───────────────────────── medidas caseiras ─────────────────────────
type SpoonKind = 'sopa' | 'cha' | 'sobremesa' | 'servir';
const UNITS: { re: RegExp; g: number | null; label: string; spoon?: SpoonKind }[] = [
  { re: /^(kg|quilos?)\b/, g: 1000, label: 'kg' },
  { re: /^(g|gr|grs|gramas?)\b/, g: 1, label: 'g' },
  { re: /^(ml|mls)\b/, g: 1, label: 'ml' },
  { re: /^(l|litros?)\b/, g: 1000, label: 'l' },
  { re: /^colher(es|zinhas?)? (de )?sopa\b/, g: 15, label: 'colher de sopa', spoon: 'sopa' },
  { re: /^colher(es|zinhas?)? (de )?(cha|cafe)\b/, g: 5, label: 'colher de chá', spoon: 'cha' },
  { re: /^colher(es|zinhas?)? (de )?sobremesa\b/, g: 10, label: 'colher de sobremesa', spoon: 'sobremesa' },
  { re: /^colher(es)? (de )?servir\b/, g: 45, label: 'colher de servir', spoon: 'servir' },
  { re: /^colher(es|zinhas?|ada|adas)?\b/, g: 15, label: 'colher de sopa', spoon: 'sopa' },
  { re: /^(conchas?)\b/, g: 100, label: 'concha' },
  { re: /^(escumadeiras?)\b/, g: 90, label: 'escumadeira' },
  { re: /^(pegadores?)\b/, g: 110, label: 'pegador' },
  { re: /^(xicaras?|xic)\b/, g: 160, label: 'xícara' },
  { re: /^(copos?|copinhos?)\b/, g: 200, label: 'copo' },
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
  { re: /^(porc(ao|oes)|porcaozinha)\b/, g: null, label: 'porção' },
  { re: /^(pratos?)\b(?! feito)/, g: null, label: 'prato' },
];
/**
 * Peso (g) de 1 colher cheia por alimento do banco padrão do app — medidas caseiras de referência
 * (Pinheiro et al., "Tabela para avaliação de consumo alimentar em medidas caseiras"). Itens do catálogo regional
 * trazem esse dado no próprio cadastro (`spoon`).
 */
const SPOON_BY_FOOD: Record<string, Partial<Record<SpoonKind, number>>> = {
  'arroz branco cozido': { sopa: 25, servir: 45 }, 'arroz integral cozido': { sopa: 20, servir: 45 },
  'feijao carioca cozido': { sopa: 20, servir: 50 }, 'feijao preto cozido': { sopa: 20, servir: 50 },
  'peito de frango grelhado': { sopa: 20, servir: 45 }, 'frango desfiado': { sopa: 20, servir: 45 },
  'carne bovina magra grelhada (patinho)': { sopa: 20, servir: 45 }, 'carne moida refogada': { sopa: 20, servir: 45 },
  'cuscuz de milho cozido': { sopa: 20, servir: 50 }, 'goma de tapioca': { sopa: 15 }, 'macarrao cozido': { sopa: 25, servir: 50 },
  'pure de batata': { sopa: 30, servir: 60 }, 'batata inglesa cozida': { sopa: 30, servir: 60 }, 'batata-doce cozida': { sopa: 30, servir: 60 },
  'mandioca cozida': { sopa: 30, servir: 60 }, 'aveia em flocos': { sopa: 15, cha: 4, sobremesa: 10 }, 'farinha de mandioca': { sopa: 16 },
  'granola': { sopa: 12 }, 'acucar': { sopa: 18, cha: 5, sobremesa: 10 }, 'azeite de oliva': { sopa: 8, cha: 3, sobremesa: 5 },
  'pasta de amendoim integral': { sopa: 15, cha: 5, sobremesa: 10 }, 'abacate': { sopa: 30 }, 'legumes cozidos (mix)': { sopa: 20, servir: 40 },
  'cenoura': { sopa: 12, servir: 30 }, 'abobrinha cozida': { sopa: 30, servir: 50 }, 'brocolis cozido': { sopa: 15, servir: 40 },
  'lentilha cozida': { sopa: 20, servir: 50 }, 'grao-de-bico cozido': { sopa: 22, servir: 50 }, 'ovo mexido': { sopa: 25, servir: 50 },
  'whey protein': { sopa: 10 }, 'leite em po': { sopa: 16, cha: 5 }, 'requeijao light': { sopa: 30, cha: 10 }, 'creme de ricota': { sopa: 30, cha: 10 },
  'manteiga': { sopa: 20, cha: 5 }, 'chia': { sopa: 10, cha: 4 }, 'iogurte natural zero lactose': { sopa: 20 }, 'queijo cottage': { sopa: 25 },
  'cebola': { sopa: 15 }, 'quinoa cozida': { sopa: 20, servir: 45 }, 'milho verde': { sopa: 20, servir: 45 }, 'beterraba cozida': { sopa: 20, servir: 45 },
  'abobora cozida': { sopa: 30, servir: 60 }, 'chuchu cozido': { sopa: 25, servir: 50 }, 'couve refogada': { sopa: 20, servir: 40 },
  'creme de avela': { sopa: 20, cha: 7, sobremesa: 12 }, 'estrogonofe de frango': { sopa: 25, servir: 60 }, 'feijoada': { sopa: 20, servir: 60 },
  'sorvete': { sopa: 20 }, 'leite com achocolatado': { sopa: 20 }, 'mingau de aveia': { sopa: 20 },
};
const spoonOf = (f: Food, kind: SpoonKind) => f.spoon?.[kind] ?? SPOON_BY_FOOD[norm(f.name)]?.[kind];
const SPOON_FILL: [RegExp, number, string][] = [
  [/\brasas?\b/, 0.65, 'rasa'],
  [/\b(bem cheias?|generosas?|transbordando)\b/, 1.3, 'bem cheia'],
  [/\bcheias?\b/, 1, 'cheia'],
];
const SIZE: Record<string, number> = { pequeno: 0.65, pequena: 0.65, pequenos: 0.65, pequenas: 0.65, medio: 1, media: 1, medios: 1, medias: 1, grande: 1.4, grandes: 1.4, pequenininho: 0.5, grandao: 1.6 };

// ───────────────────────── dicionário regional e limpeza ─────────────────────────
/** Expressões regionais e abreviações reescritas antes da busca. Os sinônimos de cada alimento ficam no cadastro (aliases). */
const REWRITES: [RegExp, string][] = [
  [/\bbaiao de 2\b/g, 'baiao de dois'],
  [/\bespetos\b/g, 'espetinhos'], [/\bespeto\b/g, 'espetinho'],
  [/\bespetinhos?\s+(?=\d|uma?\b|dois\b|duas\b)/g, ''],
  [/\bchurrasquinhos\b/g, 'espetinhos'], [/\bchurrasquinho\b/g, 'espetinho'],
  [/\bmetade (de|do|da) (um|uma|o|a)\b/g, 'meio'], [/\bmetade (de|do|da)\b/g, 'meio'], [/\bmetade\b/g, 'meio'],
  [/\bmeio a meio\b/g, ''],
  [/\bx[- ]?(salada|burguer|burger|bacon|tudo|egg)\b/g, 'x-$1'],
  [/\bq?ueijo de coalho\b/g, 'queijo coalho'],
  [/\b(\d+)\s*(gr|grs|gramas?)\b/g, '$1 g'],
  [/\b(\d+)(g|ml|kg)\b/g, '$1 $2'],
];
const FILLER = /^(hoje|ontem|agora|eu|a gente|comi|almocei|jantei|tomei|bebi|lanchei|merendei|foi|foram|era|eram|teve|tinha|tambem|adiciona|adicione|acrescenta|acrescente|acrescentar|inclui|coloca|bota|mais|so|apenas|uns|umas|um pouco de|pouco de|no almoco|no jantar|no lanche|no cafe da manha|de manha|a noite|de noite|na janta)\b\s*/;
const PREP: [RegExp, string][] = [
  [/\b(na brasa|no espeto)\b/, 'na brasa'], [/\b(fritos?|fritas?)\b/, 'frito'], [/\b(assados?|assadas?)\b/, 'assado'],
  [/\b(grelhados?|grelhadas?|na chapa)\b/, 'grelhado'], [/\b(cozidos?|cozidas?)\b/, 'cozido'], [/\b(refogados?|refogadas?)\b/, 'refogado'],
  [/\b(empanados?|empanadas?|a milanesa)\b/, 'empanado'], [/\b(ensopados?|ensopadas?)\b/, 'ensopado'], [/\b(no vapor)\b/, 'no vapor'],
  [/\b(crus|cruas|cru|crua)\b/, 'cru'], [/\b(desfiados?|desfiadas?)\b/, 'desfiado'],
];
const CONNECTOR_WORDS = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'com', 'no', 'na', 'em', 'meio', 'meia']);

/** Singular aproximado em português ("pães de queijo" → "pao de queijo", "espetinhos" → "espetinho"). */
export const singular = (t: string) => t.split(' ').map((w) => (w.length <= 3 ? w : w.replace(/(oes|aes)$/, 'ao').replace(/ns$/, 'm').replace(/eis$/, 'el').replace(/([^s])s$/, '$1'))).join(' ');

/** Distância de edição com troca de letras vizinhas (Damerau). */
export function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// ───────────────────────── índice de busca ─────────────────────────
interface Entry { a: string; re: RegExp; f: Food; rank: number }
interface Index { entries: Entry[]; fuse: Fuse<{ f: Food; n: string; aliases: string[]; rank: number }>; connectorRes: RegExp[]; vocab: string[]; vocabSet: Set<string> }
const rankOf = (f: Food) => (f.personal ? 0 : f.catalog === 'regional' ? 1 : f.catalog === 'taco' ? 3 : 2);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const indexCache = new WeakMap<Food[], Index>();

export function buildIndex(foods: Food[]): Index {
  const hit = indexCache.get(foods);
  if (hit) return hit;
  const entries: Entry[] = [];
  for (const f of foods) {
    const names = new Set([norm(f.name), ...(f.aliases ?? []).map(norm)]);
    for (const a of names) if (a) entries.push({ a, re: new RegExp(`(^|\\s)${esc(a)}(\\s|$)`), f, rank: rankOf(f) });
  }
  // mais longo primeiro; empate → pessoal, regional, padrão do app, TACO
  entries.sort((x, y) => y.a.length - x.a.length || x.rank - y.rank);
  const docs = foods.map((f) => ({ f, n: norm(f.name).replace(/,/g, ''), aliases: (f.aliases ?? []).map(norm), rank: rankOf(f) }));
  const fuse = new Fuse(docs, { keys: [{ name: 'aliases', weight: 2 }, { name: 'n', weight: 1 }], includeScore: true, threshold: 0.34, ignoreLocation: true, minMatchCharLength: 3 });
  // nomes com "com"/"e" ("pão com ovo", "café com leite") não podem ser quebrados em dois itens
  const connectorRes = [...new Set(entries.map((e) => e.a).filter((a) => /\s(com|e)\s/.test(a)))]
    .sort((x, y) => y.length - x.length)
    .map((a) => new RegExp(`(^|\\s)${a.split(' ').map((w) => esc(w) + (w.length > 3 ? '(?:s|es)?' : '')).join('\\s')}(?=\\s|$)`, 'g'));
  const vocabSet = new Set(entries.flatMap((e) => e.a.split(' ')).filter((w) => w.length >= 4 && /^[a-z-]+$/.test(w)));
  const idx = { entries, fuse, connectorRes, vocab: [...vocabSet], vocabSet };
  indexCache.set(foods, idx);
  return idx;
}

const has = (e: Entry, t: string) => e.re.test(t);
/** Alimento com nome/sinônimo contido no texto (com tolerância a plural). */
function exactFind(idx: Index, text: string): Entry | undefined {
  const sing = singular(text);
  return idx.entries.find((e) => has(e, text) || (sing !== text && has(e, sing)));
}
/** Corrige palavras digitadas errado comparando com o vocabulário da base ("frnago" → "frango"). */
function spellFix(idx: Index, text: string): { text: string; fixes: string[] } {
  const fixes: string[] = [];
  const words = text.split(' ').map((w) => {
    if (w.length < 4 || idx.vocabSet.has(w) || idx.vocabSet.has(singular(w)) || !/^[a-z-]+$/.test(w)) return w;
    const tol = w.length >= 8 ? 2 : 1;
    let best: { v: string; d: number } | undefined;
    for (const v of idx.vocab) {
      if (Math.abs(v.length - w.length) > tol) continue;
      // palavras curtas: exige a mesma inicial ("jaca" não vira "maçã")
      if (w.length <= 5 && v[0] !== w[0]) continue;
      const d = lev(w, v);
      if (d <= tol && (!best || d < best.d)) best = { v, d };
    }
    if (best) { fixes.push(`${w}→${best.v}`); return best.v; }
    return w;
  });
  return { text: words.join(' '), fixes };
}
/** Busca aproximada (erros de digitação, nomes parecidos) — só aceita quando alguma palavra realmente se parece. */
function fuzzyFind(idx: Index, text: string): Food | undefined {
  const q = text.split(' ').filter((w) => w.length > 1 && !CONNECTOR_WORDS.has(w)).join(' ');
  if (q.length < 3) return;
  const wantsRaw = /\bcru/.test(text);
  const res = idx.fuse.search(singular(q), { limit: 12 })
    .filter((r) => wantsRaw || !/\b(cru|crua|crus|cruas)\b/.test(r.item.n))
    .filter((r) => {
      const words = [r.item.n, ...r.item.aliases].join(' ').split(' ');
      return singular(q).split(' ').some((w) => w.length >= 4 && words.some((x) => x.length >= 4 && (w.length > 5 || x[0] === w[0]) && lev(w, x) <= (w.length >= 8 ? 2 : 1)));
    })
    .sort((a, b) => (a.score ?? 1) - (b.score ?? 1) || a.item.rank - b.item.rank);
  return res[0]?.item.f;
}

// ───────────────────────── divisão em itens ─────────────────────────
interface Segment { text: string; connector: 'start' | 'e' | 'com' | 'virgula' }
function splitSegments(text: string, idx: Index): Segment[] {
  let t = text;
  for (const re of idx.connectorRes) t = t.replace(re, (m) => m.replace(/\s(com|e)\s/g, '~$1~'));
  const out: Segment[] = [];
  const parts = t.split(/(,|;|\s\+\s|\se\s(?!meio\b|meia\b)|\scom\s|\smais\s|\salem de\s)/);
  let conn: Segment['connector'] = 'start';
  let prevConn: Segment['connector'] = 'start';
  for (const p of parts) {
    const sep = p.trim();
    if ([',', ';', '+'].includes(sep)) { conn = 'virgula'; continue; }
    if (sep === 'e') { conn = prevConn === 'com' ? 'com' : 'e'; continue; }
    if (sep === 'com') { conn = 'com'; continue; }
    if (sep === 'mais' || sep === 'alem de') { conn = 'e'; continue; }
    const s = p.replace(/~/g, ' ').trim();
    if (!s) continue;
    // "1 espetinho de frango 1 de carne" → quebra antes de uma nova quantidade quando o trecho já tem a sua
    const toks = s.split(' ');
    let start = 0;
    for (let i = 1; i < toks.length; i++) {
      const prev = toks[i - 1];
      const leftHasQty = toks.slice(start, i).some(isQtyToken);
      const next = toks[i + 1] ?? '';
      if (isQtyToken(toks[i]) && !/^\d+[a-z]+$/.test(toks[i]) && leftHasQty && !CONNECTOR_WORDS.has(prev) && !isQtyToken(prev) && !/^(g|ml|kg|l|gramas?)$/.test(next) && !(toks[i] in NUMBER_WORDS && /^(e)$/.test(prev))) {
        out.push({ text: toks.slice(start, i).join(' '), connector: start === 0 ? conn : 'virgula' });
        start = i;
      }
    }
    out.push({ text: toks.slice(start).join(' '), connector: start === 0 ? conn : 'virgula' });
    prevConn = start === 0 ? conn : 'virgula';
    conn = 'virgula';
  }
  return out;
}

// ───────────────────────── interpretação ─────────────────────────
const HEADS = ['espetinho', 'pratinho', 'pastel', 'pao', 'acai', 'suco', 'tapioca', 'pizza', 'sanduiche', 'caldo', 'bolo', 'escondidinho'];
function headOf(f: Food, alias: string): string | undefined {
  if (f.head) return f.head;
  const w = alias.split(' ')[0];
  return HEADS.includes(w) ? w : undefined;
}

export function normalizeMealText(text: string) {
  let t = norm(text)
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[.;!?](?!\d)/g, ',')
    .replace(/[()"“”]/g, ' ');
  for (const [re, rep] of REWRITES) t = t.replace(re, rep);
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Interpreta uma descrição em linguagem natural.
 * Ex.: "1 espeto de frango 1 de carne e 4 colheres de baião de 2"
 * Valores são ESTIMATIVAS: o usuário confirma antes de salvar.
 */
export function parseMealText(text: string, foods: Food[]): ParsedItem[] {
  const idx = buildIndex(foods);
  const segs = splitSegments(normalizeMealText(text), idx);
  const out: ParsedItem[] = [];
  let lastHead: string | undefined;
  let lastComposite: { item: ParsedItem; f: Food } | undefined;

  for (const seg of segs) {
    let chunk = seg.text;
    while (FILLER.test(chunk)) chunk = chunk.replace(FILLER, '');
    chunk = chunk.trim();
    if (!chunk || /^(de|do|da|o|a|os|as)$/.test(chunk)) continue;

    // quantidade e medida
    const q = findQty(chunk);
    let qty: number | null = q ? q.qty : null;
    let rest = chunk;
    let before = '';
    let unit: (typeof UNITS)[number] | undefined;
    if (q) {
      before = chunk.slice(0, q.index).trim();
      rest = chunk.slice(q.index + q.length).trim();
      unit = UNITS.find((u) => u.re.test(rest));
    }
    const unitText = unit ? (rest.match(unit.re)?.[0] ?? '') : '';
    let foodText = (before + ' ' + rest.slice(unitText.length)).trim().replace(/^(de|do|da|dos|das)\s+/, '');
    const startsWithDe = /^(de|do|da)\s/.test(rest.slice(unitText.length).trim()) && !unit;
    const fill = SPOON_FILL.find(([re]) => re.test(chunk));
    const sizeWord = Object.keys(SIZE).find((k) => new RegExp(`(^|\\s)${k}(\\s|$)`).test(foodText));
    const sizeK = sizeWord ? SIZE[sizeWord] : 1;
    const prep = PREP.find(([re]) => re.test(foodText))?.[1];
    if (fill) foodText = foodText.replace(fill[0], ' ').trim();
    if (sizeWord) foodText = foodText.replace(new RegExp(`(^|\\s)${sizeWord}(\\s|$)`), ' ').trim();
    if (!foodText && lastHead) foodText = lastHead; // "mais 2" depois de um espetinho

    // 1) contexto herdado: "1 de carne" depois de "1 espeto de frango"
    let entry: Entry | undefined;
    let viaContext = false;
    if (lastHead && seg.connector !== 'com' && !foodText.startsWith(lastHead)) {
      const e = exactFind(idx, `${lastHead} de ${foodText}`);
      const plain = exactFind(idx, foodText);
      if (e && e.a.startsWith(lastHead + ' ') && (startsWithDe || !plain || e.a.length > plain.a.length + lastHead.length)) {
        entry = e; viaContext = true;
      }
    }
    // 2) nome exato/sinônimo (com e sem a forma de preparo)
    if (!entry) entry = exactFind(idx, foodText);
    if (!entry && prep) entry = exactFind(idx, foodText.replace(PREP.find(([, p]) => p === prep)![0], ' ').replace(/\s+/g, ' ').trim());
    // 3) correção de digitação e, por fim, busca aproximada (Fuse.js)
    let fuzzy: Food | undefined;
    let fixes: string[] = [];
    if (!entry) {
      const fixed = spellFix(idx, foodText);
      if (fixed.fixes.length) { entry = exactFind(idx, fixed.text); if (entry) fixes = fixed.fixes; }
    }
    if (!entry) fuzzy = fuzzyFind(idx, foodText);
    const f = entry?.f ?? fuzzy;

    if (!f) {
      const name = foodText.replace(/^(de|do|da)\s+/, '').trim() || chunk;
      out.push({ name, grams: 0, kcal: 0, p: 0, c: 0, f: 0, estimated: true, matched: false, raw: chunk, confidence: 'baixa', qty, unit: unit?.label, note: 'Não encontrei na base — informe os gramas/kcal em “Revisar” ou salve na sua memória.' });
      lastHead = undefined;
      continue;
    }

    // acompanhamento que o prato anterior já inclui ("pratinho de creme de galinha com arroz")
    if (seg.connector === 'com' && lastComposite?.f.includes?.length && qty == null) {
      const keys = [norm(f.name), entry?.a ?? '', foodText, singular(foodText)];
      const inc = lastComposite.f.includes.find((x) => keys.some((k) => k && (k === x || k.startsWith(x + ' ') || x.startsWith(k))));
      if (inc) {
        out.push({ name: f.name, grams: 0, kcal: 0, p: 0, c: 0, f: 0, estimated: true, matched: true, raw: chunk, confidence: 'alta', included: true, foodId: f.id, note: `já incluído no ${lastComposite.f.name.toLowerCase()}` });
        continue;
      }
    }

    // gramas
    let grams: number;
    let confidence: ParsedItem['confidence'];
    let note: string;
    const isSpoonUnit = /colher/.test(f.unitName ?? '');
    if (qty != null && unit?.spoon) {
      const specific = spoonOf(f, unit.spoon) ?? (isSpoonUnit && f.unitName === unit.label ? f.unitGrams : undefined);
      const per = (specific ?? unit.g!) * (fill ? fill[1] : 1);
      grams = qty * per;
      confidence = specific ? 'média' : 'baixa';
      note = `${fmtQty(qty)} ${plural(unit.label, qty)}${fill ? ' ' + plural(fill[2], qty) : ''} ≈ ${Math.round(per)} g cada${specific ? '' : ' (medida genérica)'}`;
    } else if (qty != null && unit?.g && ['g', 'ml', 'kg', 'l'].includes(unit.label)) {
      grams = qty * unit.g; confidence = 'alta'; note = `${fmtQty(qty)} ${unit.label}`;
    } else if (qty != null && unit && f.unitName && norm(f.unitName) === norm(unit.label) && f.unitGrams) {
      grams = qty * f.unitGrams * sizeK; confidence = 'média';
      note = `${fmtQty(qty)} ${plural(unit.label, qty)} ≈ ${Math.round(f.unitGrams * sizeK)} g cada`;
    } else if (qty != null && unit?.g) {
      grams = qty * unit.g * sizeK; confidence = 'média';
      note = `${fmtQty(qty)} ${plural(unit.label, qty)} ≈ ${Math.round(unit.g)} g cada (estimativa)`;
    } else if (qty != null) {
      const per = (isSpoonUnit ? f.unitGrams ?? 15 : f.unitGrams ?? 100) * sizeK;
      grams = qty * per; confidence = f.unitName && f.unitName !== 'porção' ? 'média' : 'baixa';
      note = `${fmtQty(qty)} ${plural(unit?.label || f.unitName || 'porção', qty)}${sizeWord ? ' ' + sizeWord : ''} ≈ ${Math.round(per)} g cada`;
    } else {
      grams = (isSpoonUnit && f.unitGrams ? f.unitGrams * 2 : f.unitGrams ?? 100) * sizeK; confidence = 'baixa';
      note = `quantidade não informada — ${isSpoonUnit ? '2 colheres' : '1 ' + (f.unitName ?? 'porção')}${f.personal ? ' (sua porção habitual)' : ''} ≈ ${Math.round(grams)} g`;
    }
    if (f.personal && !note.includes('habitual')) note += ' · sua referência';
    if (viaContext) note += ` · entendido como ${f.name.toLowerCase()}`;
    if (fuzzy) { note += ` · interpretado como “${f.name}”`; confidence = 'baixa'; }
    else if (fixes.length) { note += ` · corrigido: ${fixes.join(', ')}`; if (confidence === 'alta') confidence = 'média'; }
    else if (entry && !viaContext) {
      // palavras do usuário que ficaram de fora do nome encontrado → avisa
      const used = new Set([...entry.a.split(' '), ...singular(entry.a).split(' ')]);
      const leftover = singular(foodText).split(' ').filter((w) => w.length > 3 && !used.has(w) && !CONNECTOR_WORDS.has(w) && !PREP.some(([re]) => re.test(w)));
      if (leftover.length) { note += ` · interpretado como “${f.name}”`; if (confidence === 'alta') confidence = 'média'; }
    }
    const fname = norm(f.name);
    if (prep && !fname.includes(prep.slice(0, 4)) && !(fname.includes('brasa') && ['assado', 'grelhado', 'na brasa'].includes(prep))) note += ` · preparo: ${prep}`;

    const item: ParsedItem = { ...itemFromFood(f, grams, true, note), matched: true, raw: chunk, confidence, foodId: f.id, qty, unit: unit?.label ?? f.unitName, prep, alias: entry?.a ?? norm(f.name) };
    out.push(item);
    lastHead = headOf(f, entry?.a ?? norm(f.name)) ?? (viaContext ? lastHead : undefined);
    lastComposite = f.includes?.length ? { item, f } : seg.connector === 'com' ? lastComposite : undefined;
  }
  return out;
}

/** "colher de sopa" → "colheres de sopa" quando a quantidade é > 1. */
export function plural(label: string, q: number) {
  if (q <= 1) return label;
  const [w, ...r] = label.split(' ');
  const pw = /r$|z$/.test(w) ? w + 'es' : /ão$/.test(w) ? w.slice(0, -2) + 'ões' : /l$/.test(w) ? w.slice(0, -1) + 'is' : /[aeiouáéíóú]$/.test(w) ? w + 's' : w;
  return [pw, ...r.map((x) => (x === 'habitual' ? 'habituais' : x))].join(' ');
}

/** Itens que entram no total (exclui os "já incluídos" e os não encontrados). */
export const countable = (items: ParsedItem[]) => items.filter((i) => i.matched && !i.included);
/** Remove os campos auxiliares do interpretador antes de salvar. */
export const toFoodItems = (items: ParsedItem[]): FoodItem[] => countable(items).map(({ name, grams, kcal, p, c, f, estimated, note }) => ({ name, grams, kcal, p, c, f, estimated, note }));
