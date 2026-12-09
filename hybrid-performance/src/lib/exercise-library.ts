// Associação automática entre o nome de um exercício (digitado, importado ou já salvo) e a
// biblioteca universal de ilustrações. Regra principal: NUNCA associar uma imagem duvidosa.
// Só há associação automática quando todos os termos de um apelido aparecem no nome e os
// termos que sobram descrevem algo que o exercício da biblioteca realmente tem
// (equipamento, posição, pegada). Na dúvida (sobra algo diferente ou há empate), fica sem
// imagem e o usuário escolhe na biblioteca ou envia uma foto própria.
import { LIBRARY_ROWS, LIB_CATS, type LibCat } from '../db/catalog/exercise-library';
import type { Exercise, LoadType } from '../db/types';

export interface LibEntry {
  id: string;
  name: string;
  cat: LibCat;
  /** apelidos (sem o nome principal) */
  aliases: string[];
  /** tem ilustração em public/exercises/ */
  hasImage: boolean;
  implied: Set<string>;
  aliasTokens: string[][];
}

const STOP = new Set([
  'de', 'da', 'do', 'das', 'dos', 'na', 'no', 'nas', 'nos', 'com', 'em', 'a', 'o', 'e', 'as', 'os', 'ao', 'para', 'pra', 'sem', 'variacao',
  'the', 'with', 'on', 'using', 'of', 'and', 'to', 'in', 'an', 'at', 'or', 'by', 'exercicio', 'exercise',
]);

// expressões compostas → um termo canônico (aplicadas antes de separar as palavras)
const PHRASES: [RegExp, string][] = [
  [/\bc\//g, ' com '],
  [/\bem pe\b|\bstanding\b/g, ' empe '],
  [/\bpeso (do )?corpo\b|\bpeso corporal\b|\bbody ?weight\b|\bbody\b/g, ' corporal '],
  [/\b(one|single|1) (arm|leg|armed|legged)\b|\b(um|1) braco\b|\b(uma|1) perna\b|\bunilaterais\b/g, ' unilateral '],
  [/\bbarra (w|ez)\b|\bez ?bar\b|\bez\b/g, ' w '],
  [/\bpegadas?\b|\bgrips?\b/g, ' '],
  [/\bpush ?downs?\b/g, ' pushdown '],
  [/\bpull ?downs?\b/g, ' pulldown '],
  [/\bpush ?ups?\b/g, ' pushup '],
  [/\bpull ?ups?\b/g, ' pullup '],
  [/\bchin ?ups?\b/g, ' chinup '],
  [/\bcross ?overs?\b/g, ' crossover '],
  [/\bdead ?lifts?\b/g, ' deadlift '],
  [/\bstep ?ups?\b/g, ' stepup '],
  [/\bswiss ball\b|\bstability ball\b|\bexercise ball\b|\bbola suica\b|\bbola pilates\b/g, ' bola '],
  [/\bhalteres?\b|\bdumbbells?\b|\bdb\b/g, ' halter '],
  [/\bbarbells?\b/g, ' barra '],
  [/\bcabos?\b|\bcables?\b/g, ' polia '],
  [/\bmachines?\b|\baparelhos?\b/g, ' maquina '],
  [/\bseated\b|\bsentad[ao]s?\b/g, ' sentado '],
  [/\blying\b|\bdeitad[ao]s?\b/g, ' deitado '],
  [/\binclines?\b|\binclinad[ao]s?\b/g, ' inclinado '],
  [/\bdeclines?\b|\bdeclinad[ao]s?\b/g, ' declinado '],
  [/\bret[ao]s?\b|\bflat\b/g, ' reto '],
  [/\balternad[ao]s?\b|\balternating\b|\balternate\b/g, ' alternado '],
  [/\bropes?\b/g, ' corda '],
  [/\bwide\b|\babert[ao]s?\b/g, ' aberta '],
  [/\bclose\b|\bnarrow\b|\bfechad[ao]s?\b/g, ' fechada '],
  [/\bbands?\b|\belasticos?\b|\btubing\b/g, ' elastico '],
  [/\bsupinad[ao]s?\b|\bunderhand\b/g, ' supinada '],
  [/\bpronad[ao]s?\b|\boverhand\b/g, ' pronada '],
  [/\bneutr[ao]s?\b/g, ' neutra '],
  [/\bsimultane[ao]s?\b/g, ' simultaneo '],
  [/\bajoelhad[ao]s?\b|\bkneeling\b/g, ' ajoelhado '],
  [/\bcurvad[ao]s?\b|\bbent ?over\b/g, ' curvado '],
];

function singular(t: string) {
  if (t.length <= 3 || /\d/.test(t)) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao';
  if (t.endsWith('ais')) return t.slice(0, -3) + 'al';
  if (t.endsWith('eis')) return t.slice(0, -3) + 'el';
  if (t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

export function plain(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Termos canônicos de um nome de exercício (sem acentos, sinônimos unificados). */
export function exerciseTokens(name: string): string[] {
  let s = ' ' + plain(name).replace(/[º°]/g, ' ').replace(/[’']/g, '').replace(/[^a-z0-9/]+/g, ' ') + ' ';
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  const out = new Set<string>();
  for (const w of s.split(/[\s/]+/)) {
    if (!w || STOP.has(w)) continue;
    out.add(singular(w));
  }
  return [...out];
}

let _lib: LibEntry[] | null = null;
let _byId: Map<string, LibEntry> | null = null;
export function library(): LibEntry[] {
  if (_lib) return _lib;
  _lib = LIBRARY_ROWS.map(([id, name, cat, al, imp]) => {
    const aliases = al ? al.split('|') : [];
    // variações duplicadas (sem apelidos) não entram na associação automática
    const names = aliases.length ? [name, ...aliases] : [];
    return {
      id, name, cat, aliases,
      hasImage: !id.startsWith('x-'),
      implied: new Set(exerciseTokens(imp)),
      aliasTokens: names.map(exerciseTokens).filter((t) => t.length > 0),
    };
  });
  _byId = new Map(_lib.map((e) => [e.id, e]));
  return _lib;
}
export function libraryEntry(id: string | null | undefined): LibEntry | undefined {
  if (!id) return undefined;
  library();
  return _byId!.get(id);
}

const cache = new Map<string, LibEntry | null>();
/** Associação automática segura. Retorna null quando não há correspondência inequívoca. */
export function matchExercise(name: string): LibEntry | null {
  const key = plain(name).trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key)!;
  const q = new Set(exerciseTokens(name));
  let best: { e: LibEntry; extra: number; size: number } | null = null;
  let tie = false;
  for (const e of library()) {
    let mine: { extra: number; size: number } | null = null;
    for (const a of e.aliasTokens) {
      if (!a.every((t) => q.has(t))) continue;
      let extra = 0, ok = true;
      for (const t of q) {
        if (a.includes(t)) continue;
        if (!e.implied.has(t)) { ok = false; break; }
        extra++;
      }
      if (!ok) continue;
      if (!mine || extra < mine.extra || (extra === mine.extra && a.length > mine.size)) mine = { extra, size: a.length };
    }
    if (!mine) continue;
    if (!best || mine.extra < best.extra || (mine.extra === best.extra && mine.size > best.size)) { best = { e, ...mine }; tie = false; }
    else if (mine.extra === best.extra && mine.size === best.size) tie = true;
  }
  const res = best && !tie ? best.e : null;
  cache.set(key, res);
  return res;
}

/** Exercícios parecidos (para sugerir na escolha manual). Não associa nada sozinho. */
export function suggestExercises(name: string, opts: { group?: string; limit?: number; withImage?: boolean } = {}): LibEntry[] {
  const q = exerciseTokens(name);
  if (!q.length) return [];
  const cat = opts.group ? groupToCat(opts.group) : undefined;
  const scored: { e: LibEntry; s: number }[] = [];
  for (const e of library()) {
    if (opts.withImage && !e.hasImage) continue;
    let s = 0;
    for (const a of e.aliasTokens.length ? e.aliasTokens : [exerciseTokens(e.name)]) {
      const inter = a.filter((t) => q.includes(t)).length;
      if (!inter) continue;
      s = Math.max(s, inter / new Set([...a, ...q]).size);
    }
    if (s <= 0) continue;
    if (cat && e.cat === cat) s += 0.15;
    scored.push({ e, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, opts.limit ?? 8).map((x) => x.e);
}

/** Busca textual na biblioteca (nome, apelidos e categoria). */
export function searchLibrary(text: string, cat?: LibCat | null, withImage = false): LibEntry[] {
  const q = plain(text).trim().split(/\s+/).filter(Boolean);
  return library().filter((e) => {
    if (withImage && !e.hasImage) return false;
    if (cat && e.cat !== cat) return false;
    if (!q.length) return true;
    const hay = plain(e.name + ' ' + e.aliases.join(' ') + ' ' + catLabel(e.cat));
    return q.every((w) => hay.includes(w));
  }).sort((a, b) => Number(b.hasImage) - Number(a.hasImage) || a.name.localeCompare(b.name, 'pt-BR'));
}

export function catLabel(c: LibCat) { return LIB_CATS.find((x) => x.id === c)?.label ?? ''; }
export function catGroup(c: LibCat) { return LIB_CATS.find((x) => x.id === c)?.group ?? 'Outro'; }
export function groupToCat(group: string): LibCat | undefined {
  const g = plain(group);
  if (g.startsWith('peit')) return 'pe';
  if (g.startsWith('costa') || g.includes('lombar') || g.includes('dorsal')) return 'co';
  if (g.startsWith('bicep')) return 'bi';
  if (g.startsWith('tricep')) return 'tr';
  if (g.startsWith('ombro') || g.includes('trapezio') || g.includes('deltoide')) return 'om';
  if (g.startsWith('quadricep')) return 'qu';
  if (g.startsWith('posterior')) return 'po';
  if (g.startsWith('glut')) return 'gl';
  if (g.startsWith('panturrilha')) return 'pa';
  if (g.startsWith('abdom') || g.includes('core')) return 'ab';
  if (g.includes('hyrox')) return 'hy';
  if (g.includes('crossfit')) return 'cf';
  if (g.includes('corpo inteiro') || g.includes('funcional')) return 'fu';
  return undefined;
}

// ---------- caminhos das imagens ----------
const BASE = (import.meta.env?.BASE_URL as string | undefined) ?? './';
export const thumbUrl = (id: string) => `${BASE}exercises/${id}-t.webp`;
export const frameUrls = (id: string) => [`${BASE}exercises/${id}-1.webp`, `${BASE}exercises/${id}-2.webp`];

export interface ExerciseVisual {
  /** foto própria (dataURL) enviada pelo usuário */
  custom?: string;
  /** exercício da biblioteca associado (pode não ter imagem: hasImage=false) */
  entry?: LibEntry;
  /** associação feita automaticamente pelo nome (não escolhida manualmente) */
  auto: boolean;
}

/**
 * Qual imagem mostrar para um exercício.
 * Prioridade: foto própria > escolha manual na biblioteca > associação automática pelo nome.
 * libraryId === null significa que o usuário escolheu "sem imagem da biblioteca".
 */
export function exerciseVisual(ex: { name: string; image?: string | null; libraryId?: string | null } | undefined, fallbackName?: string): ExerciseVisual {
  if (ex?.image) return { custom: ex.image, entry: libraryEntry(ex.libraryId), auto: false };
  if (ex && ex.libraryId === null) return { auto: false };
  if (ex?.libraryId) { const e = libraryEntry(ex.libraryId); if (e) return { entry: e, auto: false }; }
  const m = matchExercise(ex?.name ?? fallbackName ?? '');
  return m ? { entry: m, auto: true } : { auto: false };
}

/** Tipo de carga provável para um exercício criado a partir da biblioteca. */
export function guessLoadType(e: LibEntry): LoadType {
  const t = new Set([...e.implied, ...e.aliasTokens.flat()]);
  if (t.has('halter')) return 'per_dumbbell';
  if (t.has('maquina') || t.has('polia') || t.has('smith')) return 'machine';
  if (t.has('corporal')) return 'bodyweight';
  return 'total';
}

/** Dados para criar um exercício novo a partir da biblioteca. */
export function exerciseFromLibrary(e: LibEntry): Partial<Exercise> {
  return { name: e.name, muscleGroup: catGroup(e.cat), instructions: '', loadType: guessLoadType(e), restSec: 90, libraryId: e.id };
}

/**
 * Baixa em segundo plano (uma única vez) as imagens ampliadas dos exercícios dos treinos
 * cadastrados, para que também fiquem disponíveis offline. As miniaturas já vêm no pré-cache.
 * O service worker guarda as respostas (CacheFirst), então não há consultas repetidas.
 */
export function warmExerciseImages(exercises: { name: string; image?: string | null; libraryId?: string | null }[]) {
  if (typeof window === 'undefined' || !navigator.onLine || !('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
  const KEY = 'hp-ex-img-warm';
  let done: string[] = [];
  try { done = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { /* ignora */ }
  const ids = [...new Set(exercises.map((e) => exerciseVisual(e).entry).filter((e): e is LibEntry => !!e?.hasImage).map((e) => e.id))].filter((id) => !done.includes(id));
  if (!ids.length) return;
  const run = async () => {
    for (const id of ids) {
      try {
        const res = await Promise.all(frameUrls(id).map((u) => fetch(u)));
        if (res.every((r) => r.ok)) done.push(id);
      } catch { return; }
    }
    localStorage.setItem(KEY, JSON.stringify(done.slice(-600)));
  };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (idle) idle(() => void run()); else setTimeout(() => void run(), 3000);
}
