import type { Food, FoodItem, MealLog } from '../db/types';
import { norm, scaleItem, sumItems } from './nutrition';
import { countable, fmtQty, lev, parseMealText, plural, singular, type ParsedItem } from './interpreter';

/**
 * Lógica do assistente de calorias (sem interface). Tudo roda no aparelho, sem internet e sem custo.
 * - frases novas → interpretador local;
 * - correções conversando ("era coxinha da asa", "acrescenta duas colheres de baião", "retira a farofa",
 *   "na verdade foram dois espetinhos") → alteram a última refeição em vez de criar outra;
 * - "importar análise" → lê a resposta de outro assistente (JSON, tabela ou lista).
 */

export interface MealReply {
  kind: 'meal';
  items: ParsedItem[];
  mealName: string;
  source: MealLog['source'];
  /** o que a correção mudou (mostrado ao usuário) */
  changes?: string[];
  /** sugestão de aprendizado após uma troca: “coxinha” → Coxinha da asa */
  learn?: { said: string; foodId: string; foodName: string };
  /** total informado pelo texto importado (para conferência) */
  statedTotal?: number;
}
export type ChatReply =
  | MealReply
  | { kind: 'info'; text: string }
  | { kind: 'photo' }
  | { kind: 'summary' }
  | { kind: 'help' }
  | { kind: 'empty' };

export const totalOf = (items: ParsedItem[]) => sumItems(countable(items));
/** Há alimento que não entrou na conta → o total é parcial. */
export const isPartial = (items: ParsedItem[]) => items.some((i) => !i.matched);

const SUMMARY_RE = /\b(quanto (falta|ainda|posso)|quantas calorias (eu )?(comi|consumi|ja)|resumo|como estou|saldo|total (de )?hoje|meu dia)\b/;
const HELP_RE = /^(oi|ola|ajuda|help|como funciona|o que (voce )?(faz|sabe)|bom dia|boa tarde|boa noite)\b/;

/** Nome sugerido para a refeição a partir do texto ou do horário. */
export function guessMealName(text: string, time: string): string {
  const t = norm(text);
  if (/\b(pre[- ]?treino)\b/.test(t)) return 'Pré-treino';
  if (/\b(pos[- ]?treino)\b/.test(t)) return 'Pós-treino';
  if (/\b(cafe da manha|desjejum)\b/.test(t)) return 'Café da manhã';
  if (/\b(almoco|almocei)\b/.test(t)) return 'Almoço';
  if (/\b(jantar|jantei|janta)\b/.test(t)) return 'Jantar';
  if (/\b(ceia)\b/.test(t)) return 'Ceia';
  if (/\b(lanche|lanchei)\b/.test(t)) return 'Lanche';
  const h = parseInt(time.slice(0, 2), 10);
  if (h < 10) return 'Café da manhã';
  if (h < 11) return 'Lanche da manhã';
  if (h < 15) return 'Almoço';
  if (h < 18) return 'Lanche da tarde';
  if (h < 22) return 'Jantar';
  return 'Ceia';
}

// ───────────────────────── correções conversando ─────────────────────────
export type Correction =
  | { op: 'remove'; target: string }
  | { op: 'add'; text: string }
  | { op: 'replace'; target?: string; text: string }
  | { op: 'qty'; qty: number; target: string };

const NUM_RE = '(\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|meio|meia)';
const NUMS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, meio: 0.5, meia: 0.5 };
const toNum = (s: string) => NUMS[s] ?? parseFloat(s.replace(',', '.'));
const ART = '(?:o |a |os |as |um |uma )?';

/** Reconhece frases de correção. Devolve null quando a frase descreve uma refeição nova. */
export function detectCorrection(text: string): Correction | null {
  const t = norm(text).replace(/[.!]+$/g, '').replace(/^(ops|opa|corrigindo|correcao|desculpa|alias)[,:]?\s+/, '').replace(/^na verdade,?\s+/, 'na verdade ').trim();
  const v = t.replace(/^na verdade /, '');
  let m: RegExpMatchArray | null;
  if ((m = v.match(new RegExp(`^(?:retira|retire|tira|tire|remove|remova|exclui|exclua|apaga|apague|sem)\\s+${ART}(.+)$`)))) return { op: 'remove', target: m[1] };
  if ((m = v.match(new RegExp(`^nao (?:comi|teve|tinha|tomei|bebi)\\s+${ART}(.+)$`)))) return { op: 'remove', target: m[1] };
  if ((m = v.match(new RegExp(`^(?:troca|troque|trocar|substitui|substitua|muda|mude)\\s+${ART}(.+?) (?:por|pelo|pela) (.+)$`)))) return { op: 'replace', target: m[1], text: m[2] };
  if ((m = v.match(new RegExp(`^nao (?:era|foi|foram|eram)\\s+${ART}(.+?),? (?:era|foi|foram|eram|e sim|mas sim|mas)\\s+(.+)$`)))) return { op: 'replace', target: m[1], text: m[2] };
  if ((m = v.match(new RegExp(`^(?:foram|era|eram|foi|comi)\\s+(?:so |apenas )?${NUM_RE}\\s+(.+)$`)))) return { op: 'qty', qty: toNum(m[1]), target: m[2] };
  if ((m = v.match(new RegExp(`^(?:foram|eram|era|foi)\\s+(?:so |apenas )?${NUM_RE}$`)))) return { op: 'qty', qty: toNum(m[1]), target: '' };
  if ((m = v.match(/^(?:era|eram|foi|foram)\s+(?:o |a |os |as )?(.+)$/))) return { op: 'replace', text: m[1] };
  if ((m = v.match(/^(?:acrescenta|acrescente|adiciona|adicione|inclui|inclua|coloca|coloque|bota|faltou|esqueci(?: de (?:falar|colocar|dizer))?|tambem teve|teve tambem|e mais)\s+(.+)$/))) return { op: 'add', text: m[1].replace(/^(?:mais|tambem)\s+/, '') };
  if ((m = v.match(/^mais\s+(.+)$/))) return { op: 'add', text: m[1] };
  return null;
}

const STOP = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'e', 'na', 'no', 'em', 'meu', 'minha']);
const words = (s: string) => singular(norm(s)).replace(/[(),]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
const near = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && lev(a, b) <= 1) || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b));

/** Item da refeição mais parecido com o texto (por palavras do nome ou da medida). Empate → o último. */
function findTarget(items: ParsedItem[], target: string): number {
  const tw = words(target);
  if (!tw.length) return -1;
  let best = -1, bestScore = 0;
  items.forEach((it, i) => {
    const iw = [...words(it.name), ...words(it.alias ?? ''), ...words(it.raw), ...words(it.unit ?? '')];
    const score = tw.filter((w) => iw.some((x) => near(w, x))).length;
    if (score > 0 && score >= bestScore) { best = i; bestScore = score; }
  });
  return best;
}

const hasQty = (s: string) => new RegExp(`^${NUM_RE}\\b`).test(norm(s));
const HEADS = ['espetinho', 'pratinho', 'pastel', 'tapioca', 'acai', 'caldo', 'escondidinho'];

const UNIT_PREFIX = /^(g|gr|gramas?|ml|kg|l|colher(es|zinhas?)?( de (sopa|cha|sobremesa|servir))?|conchas?|fatias?|unidades?|porc(ao|oes)|pedac(o|os)|doses?|copos?|xicaras?)\s+/;
/** O que o usuário disse para o item, sem quantidade e medida ("100 g de frango" → "frango"). */
export function saidOf(raw: string) {
  return norm(raw).replace(new RegExp(`^${NUM_RE}\\b\\s*`), '').replace(UNIT_PREFIX, '').replace(/^(de|do|da|dos|das)\s+/, '').trim();
}

/** Reinterpreta "X" mantendo a quantidade do item antigo ("1 coxinha" + "era coxinha da asa" → 1 coxinha da asa). */
function reparseLike(old: ParsedItem | undefined, text: string, foods: Food[]): ParsedItem[] {
  const t = norm(text).replace(/^(de|do|da|dos|das)\s+/, '');
  if (!old || hasQty(t) || old.qty == null) return parseMealText(t, foods);
  const q = old.qty;
  const head = (old.alias ?? norm(old.name)).split(' ')[0];
  if (HEADS.includes(head) && !t.startsWith(head)) {
    const r = parseMealText(`${q} ${head} de ${t}`, foods);
    if (r.length === 1 && r[0].matched && (r[0].alias ?? '').startsWith(head)) return r;
  }
  const u = old.unit ?? '';
  const keep = ['g', 'ml', 'kg', 'l'].includes(u) ? `${u} de ` : /colher/.test(u) ? `${q > 1 ? plural(u, 2) : u} de ` : '';
  return parseMealText(`${q} ${keep}${t}`, foods);
}

/** Soma dois itens do mesmo alimento (ex.: arroz + mais duas colheres de arroz). */
function mergeInto(a: ParsedItem, b: ParsedItem): ParsedItem {
  const grams = a.grams + b.grams;
  const scaled = scaleItem(a, grams);
  const qty = a.qty != null && b.qty != null && a.unit === b.unit ? a.qty + b.qty : null;
  const unitLabel = qty != null && a.unit ? ` (${fmtQty(qty)} ${plural(a.unit, qty)})` : '';
  return { ...a, ...scaled, qty, note: `somado: ${a.grams} g + ${b.grams} g = ${grams} g${unitLabel}` };
}

/** Aplica uma correção à refeição. Devolve null quando não dá para aplicar (ex.: item não encontrado). */
export function applyCorrection(meal: MealReply, c: Correction, foods: Food[]): { reply: MealReply } | { error: string } {
  const items = [...meal.items];
  const changes: string[] = [];
  let learn: MealReply['learn'];
  if (c.op === 'remove') {
    const i = findTarget(items, c.target);
    if (i < 0) return { error: `Não encontrei “${c.target}” na última refeição. Itens: ${items.map((x) => x.name).join(', ')}.` };
    const [gone] = items.splice(i, 1);
    changes.push(gone.included ? `Retirado: ${gone.name} (fazia parte do prato; para descontar, ajuste os gramas do prato)` : `Retirado: ${gone.name} (−${gone.kcal} kcal)`);
  } else if (c.op === 'add') {
    const added = parseMealText(c.text, foods);
    if (!added.length) return { error: 'Não entendi o que acrescentar. Ex.: “acrescenta duas colheres de baião”.' };
    for (const a of added) {
      const j = a.matched && !a.included ? items.findIndex((x) => x.matched && !x.included && x.foodId === a.foodId) : -1;
      if (j >= 0) { items[j] = mergeInto(items[j], a); changes.push(`${a.name}: +${a.grams} g (+${a.kcal} kcal)`); }
      else { items.push(a); changes.push(a.matched ? `Acrescentado: ${a.name} (+${a.kcal} kcal)` : `Acrescentado: “${a.name}”, mas não está na base`); }
    }
  } else if (c.op === 'qty') {
    let i = c.target ? findTarget(items, c.target) : -1;
    if (i < 0 && !c.target) i = countable(items).length === 1 ? items.indexOf(countable(items)[0]) : items.length - 1;
    if (i < 0) {
      // "era 1 coxinha da asa" sem item parecido → troca o último item
      return applyCorrection(meal, { op: 'replace', text: `${c.qty} ${c.target}` }, foods);
    }
    const old = items[i];
    // a frase cita outro alimento ("foram 3 colheres de arroz" com arroz já na lista) → reinterpreta
    const re = c.target ? parseMealText(`${c.qty} ${c.target}`, foods) : [];
    if (re.length === 1 && re[0].matched && re[0].foodId === old.foodId && re[0].unit !== old.unit) {
      items[i] = re[0];
    } else {
      const per = old.grams / (old.qty || 1);
      const unit = old.unit ?? 'porção';
      items[i] = { ...old, ...scaleItem(old, Math.round(per * c.qty)), qty: c.qty, note: `${fmtQty(c.qty)} ${plural(unit, c.qty)} ≈ ${Math.round(per)} g cada · corrigido` };
    }
    changes.push(`${old.name}: ${old.grams} g → ${items[i].grams} g (${items[i].kcal - old.kcal >= 0 ? '+' : ''}${items[i].kcal - old.kcal} kcal)`);
  } else {
    let i = c.target ? findTarget(items, c.target) : -1;
    if (c.target && i < 0) return { error: `Não encontrei “${c.target}” na última refeição.` };
    const probe = parseMealText(c.text, foods)[0];
    if (i < 0) {
      // sem alvo: o item mais parecido com o novo; senão, o único ou o último
      i = probe ? findTarget(items, probe.matched ? `${probe.name} ${c.text}` : c.text) : -1;
      if (i < 0) i = countable(items).length === 1 ? items.indexOf(countable(items)[0]) : items.length - 1;
    }
    const old = items[i];
    const repl = reparseLike(old, c.text, foods);
    if (!repl.length) return { error: 'Não entendi a correção.' };
    items.splice(i, 1, ...repl);
    const r0 = repl[0];
    changes.push(`${old?.name ?? '?'} → ${repl.map((x) => x.name).join(' + ')}${r0.matched ? ` (${old ? (r0.kcal - old.kcal >= 0 ? '+' : '') + (r0.kcal - old.kcal) + ' kcal' : ''})` : ' (não está na base)'}`);
    // o que o usuário disse antes ("coxinha") pode virar uma referência pessoal
    // (só quando é o mesmo alimento mal interpretado: as palavras se parecem — não numa troca de alimento)
    const said = old?.raw ? saidOf(old.raw) : '';
    const sameThing = !c.target && said && words(said).filter((w) => !HEADS.includes(w)).some((w) => words(r0?.name ?? '').some((x) => near(w, x)));
    if (r0?.matched && r0.foodId && sameThing && said !== norm(r0.name)) learn = { said, foodId: r0.foodId, foodName: r0.name };
  }
  return { reply: { ...meal, items, changes, learn, statedTotal: undefined } };
}

// ───────────────────────── resposta principal ─────────────────────────
export function answer(text: string, foods: Food[], time: string, last?: MealReply | null): ChatReply {
  const t = norm(text);
  if (!t) return { kind: 'empty' };
  if (SUMMARY_RE.test(t)) return { kind: 'summary' };
  if (HELP_RE.test(t) && t.split(' ').length <= 4) return { kind: 'help' };
  if (last) {
    const c = detectCorrection(text);
    if (c) {
      const r = applyCorrection(last, c, foods);
      return 'error' in r ? { kind: 'info', text: r.error } : r.reply;
    }
  }
  // "quantas calorias tem 2 colheres de arroz?" → só a parte dos alimentos
  const foodText = t.replace(/\b(quantas? (calorias|kcal|proteinas?)|qual (o valor|as calorias)|tem|de calorias|kcal)\b\s*/g, ' ');
  const items = parseMealText(foodText, foods);
  if (!items.length) return { kind: 'empty' };
  return { kind: 'meal', items, mealName: guessMealName(text, time), source: 'text' };
}

/** Itens de um atalho/refeição salva → itens editáveis do chat. */
export const fromFoodItems = (items: FoodItem[]): ParsedItem[] =>
  items.map((it) => ({ ...it, matched: true, raw: it.name, confidence: 'alta' as const, qty: null }));

/** Comida frequente nos registros (para seleção rápida com poucos toques). */
export function frequentFoods(logs: MealLog[], limit = 10): string[] {
  const count = new Map<string, { name: string; n: number }>();
  for (const l of logs) for (const it of l.items) {
    const k = norm(it.name);
    const c = count.get(k) ?? { name: it.name, n: 0 };
    c.n++; count.set(k, c);
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((x) => x.name);
}

// ───────────────────────── importar análise de outro assistente ─────────────────────────
export const IMPORT_PROMPT = `Analise a refeição abaixo e estime os valores nutricionais, usando de preferência a Tabela TACO/TBCA e medidas caseiras brasileiras.
Responda SOMENTE com um JSON neste formato (sem texto antes ou depois):
{"refeicao":"Almoço","itens":[{"alimento":"Arroz branco cozido","quantidade":"4 colheres de sopa","gramas":100,"kcal":128,"proteina_g":2.5,"carboidrato_g":28.1,"gordura_g":0.2,"observacao":""}],"total":{"kcal":128,"proteina_g":2.5,"carboidrato_g":28.1,"gordura_g":0.2}}
Regras: inclua TODOS os alimentos citados ou visíveis, mesmo os incertos (explique a dúvida em "observacao"); não invente itens; gramas e valores do que foi consumido (não por 100 g).

Refeição: `;

const keyOf = (k: string) => norm(k).replace(/[^a-z]/g, '');
const numOf = (v: unknown): number | null => {
  if (typeof v === 'number' && isFinite(v)) return v;
  if (typeof v === 'string') { const m = v.replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; }
  return null;
};
const FIELDS: Record<'name' | 'grams' | 'kcal' | 'p' | 'c' | 'f' | 'note' | 'qty', RegExp> = {
  name: /^(alimento|nome|name|item|food|descricao|prato)/,
  grams: /^(gramas?|peso|grams?|g$|quantidadeg|qtdg|pesog|massa)/,
  kcal: /^(kcal|calorias?|energia|calories|cal$)/,
  p: /^(prot|p$|ptn)/,
  c: /^(carb|cho|c$|hc)/,
  f: /^(gord|lip|fat|g?ord|f$)/,
  note: /^(obs|nota|notes?|comentario|duvida)/,
  qty: /^(quantidade|qtd|medida|porcao|portion)/,
};
const fieldOf = (k: string) => (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).find((f) => FIELDS[f].test(keyOf(k)));

interface RawImport { name: string; grams: number | null; kcal: number | null; p: number | null; c: number | null; f: number | null; note?: string; qty?: string }

function fromJson(text: string): { rows: RawImport[]; meal?: string; total?: number } | null {
  const a = text.search(/[[{]/);
  if (a < 0) return null;
  const b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  let j: unknown;
  try { j = JSON.parse(text.slice(a, b + 1)); } catch { return null; }
  const obj = (Array.isArray(j) ? { itens: j } : j) as Record<string, unknown>;
  const list = Object.entries(obj).find(([k, v]) => Array.isArray(v) && /^(itens|items|alimentos|foods|refeicao)/.test(keyOf(k)))?.[1] as Record<string, unknown>[] | undefined;
  if (!list) return null;
  const rows = list.filter((o) => o && typeof o === 'object').map((o) => {
    const r: RawImport = { name: '', grams: null, kcal: null, p: null, c: null, f: null };
    for (const [k, v] of Object.entries(o)) {
      const fl = fieldOf(k);
      if (!fl) continue;
      if (fl === 'name') r.name = String(v ?? '').trim();
      else if (fl === 'note') r.note = String(v ?? '').trim() || undefined;
      else if (fl === 'qty') { if (typeof v === 'number' && r.grams == null) r.grams = v; else r.qty = String(v ?? '').trim() || undefined; }
      else if (r[fl] == null) r[fl] = numOf(v);
    }
    return r;
  });
  const meal = Object.entries(obj).find(([k, v]) => typeof v === 'string' && /^(refeicao|meal|nome)/.test(keyOf(k)))?.[1] as string | undefined;
  const tot = Object.entries(obj).find(([k]) => /^total/.test(keyOf(k)))?.[1];
  const total = tot && typeof tot === 'object' ? numOf(Object.entries(tot as Record<string, unknown>).find(([k]) => fieldOf(k) === 'kcal')?.[1]) ?? undefined : numOf(tot) ?? undefined;
  return { rows, meal, total };
}

function fromTable(lines: string[]): { rows: RawImport[]; total?: number } | null {
  const tl = lines.filter((l) => (l.match(/\|/g) ?? []).length >= 2);
  if (tl.length < 2) return null;
  const cells = (l: string) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((x) => x.trim());
  const head = cells(tl[0]).map(fieldOf);
  if (!head.includes('name') && !head.includes('kcal')) return null;
  const nameCol = head.includes('name') ? head.indexOf('name') : 0;
  const rows: RawImport[] = [];
  let total: number | undefined;
  for (const l of tl.slice(1)) {
    const c = cells(l);
    if (c.every((x) => /^:?-{2,}:?$/.test(x) || !x)) continue;
    const r: RawImport = { name: c[nameCol]?.replace(/\*/g, '').trim() ?? '', grams: null, kcal: null, p: null, c: null, f: null };
    head.forEach((h, i) => {
      if (!h || i === nameCol) return;
      if (h === 'note') r.note = c[i] || undefined;
      else if (h === 'qty') { const n = numOf(c[i]); if (/\bg\b|gramas?/.test(norm(c[i] ?? '')) && n != null && r.grams == null) r.grams = n; else r.qty = c[i] || undefined; }
      else if (h !== 'name') r[h] = numOf(c[i]);
    });
    if (/^total/.test(norm(r.name))) { total = r.kcal ?? undefined; continue; }
    if (r.name) rows.push(r);
  }
  return rows.length ? { rows, total } : null;
}

const N = '(\\d+(?:[.,]\\d+)?)';
function fromLines(lines: string[]): { rows: RawImport[]; total?: number } {
  const rows: RawImport[] = [];
  let total: number | undefined;
  for (const raw of lines) {
    const l = norm(raw).replace(/\*/g, '').replace(/^\s*([-•·]|\d+[.)])\s*/, '').trim();
    const kcalM = l.match(new RegExp(`${N}\\s*(kcal|calorias|cal)\\b`));
    if (/^total/.test(l)) { if (kcalM) total = parseFloat(kcalM[1].replace(',', '.')); continue; }
    let rest = l;
    const gM = rest.match(new RegExp(`${N}\\s*(g|gramas?|ml)\\b(?!\\s*(de )?(prot|carb|gord|lip))`));
    if (!kcalM && !gM) continue;
    const grams = gM ? parseFloat(gM[1].replace(',', '.')) : null;
    if (gM) rest = rest.replace(gM[0], ' ');
    const grab = (label: string) => {
      const m = rest.match(new RegExp(`\\b(?:${label})\\w*\\s*[:=]?\\s*${N}`)) ?? rest.match(new RegExp(`${N}\\s*g?\\s*(?:de )?(?:${label})`));
      return m ? parseFloat(m[1].replace(',', '.')) : null;
    };
    const name = raw.replace(/\*/g, '').replace(/^\s*([-•·]|\d+[.)])\s*/, '').split(/[:(–—]|\s-\s|\d/)[0].trim();
    if (!name) continue;
    const note = raw.match(/\(([^)]*[a-zA-Z][^)]*)\)/)?.[1];
    rows.push({ name, grams, kcal: kcalM ? parseFloat(kcalM[1].replace(',', '.')) : null, p: grab('p\\b|prot|ptn'), c: grab('c\\b|carb|cho'), f: grab('g\\b|gord|lip'), note: note && !/^\d+\s*g$/.test(note.trim()) ? note : undefined });
  }
  return { rows, total };
}

/** Lê a resposta de outro assistente (ChatGPT, Claude…) colada pelo usuário: JSON, tabela ou lista. */
export function parseImport(text: string, foods: Food[], time: string): MealReply | null {
  const json = fromJson(text);
  const lines = text.split(/\r?\n/);
  const src = json ?? fromTable(lines) ?? fromLines(lines);
  if (!src.rows.length) return null;
  const items: ParsedItem[] = src.rows.map((r) => {
    const base = { raw: r.name, qty: null, unit: r.qty } as const;
    const extra = [r.qty, r.note].filter(Boolean).join(' · ');
    if (r.kcal != null) {
      const missing = [r.p == null && 'proteína', r.c == null && 'carboidrato', r.f == null && 'gordura'].filter(Boolean);
      return {
        ...base, name: r.name, grams: Math.round(r.grams ?? 0), kcal: Math.round(r.kcal), p: r.p ?? 0, c: r.c ?? 0, f: r.f ?? 0, estimated: true, matched: true,
        confidence: missing.length ? 'baixa' : 'média',
        note: ['importado', extra, r.grams == null && 'peso não informado', missing.length && `sem ${missing.join('/')} no texto`].filter(Boolean).join(' · '),
      };
    }
    // sem calorias no texto: calcula pela base local quando há o peso
    if (r.grams != null) {
      const local = parseMealText(`${r.grams} g de ${r.name}`, foods)[0];
      if (local?.matched) return { ...local, note: `kcal calculadas pela base local (o texto não trazia)${extra ? ' · ' + extra : ''}` };
    }
    return { ...base, name: r.name, grams: Math.round(r.grams ?? 0), kcal: 0, p: 0, c: 0, f: 0, estimated: true, matched: false, confidence: 'baixa', note: `sem calorias no texto${extra ? ' · ' + extra : ''} — informe em “Revisar”` };
  });
  const meal = (json && 'meal' in json && json.meal) || undefined;
  return { kind: 'meal', items, mealName: meal || guessMealName(text, time), source: 'import', statedTotal: src.total };
}

// ───────────────────────── memória pessoal ─────────────────────────
/** Cria uma referência pessoal ("meu espetinho de carne") a partir de um item do chat. Valores guardados por 100 g. */
export function personalFoodFrom(it: ParsedItem, name: string, aliases: string[], base?: Food) {
  const k = it.grams ? 100 / it.grams : 1;
  const al = [...new Set([name, ...aliases].map((a) => norm(a)).filter(Boolean))];
  return {
    name: name.trim(), aliases: al,
    kcal: Math.round(it.kcal * k), p: +(it.p * k).toFixed(1), c: +(it.c * k).toFixed(1), f: +(it.f * k).toFixed(1),
    unitName: 'porção habitual', unitGrams: Math.round(it.grams) || 100,
    spoon: base?.spoon, head: base?.head, includes: base?.includes,
    personal: true, custom: true, tags: ['pessoal'],
    source: `pessoal (baseado em ${base?.name ?? it.name})`, corrections: [] as string[],
  } satisfies Partial<Food>;
}
