import type { Food, FoodItem } from '../db/types';
import { norm, parseMealText, sumItems, type ParsedItem } from './nutrition';

/** Resposta do assistente de calorias. Tudo é calculado no aparelho, sem enviar dados a serviços externos. */
export type ChatReply =
  | { kind: 'meal'; items: ParsedItem[]; unknown: string[]; total: ReturnType<typeof sumItems>; mealName: string; source?: 'local' | 'ia'; comment?: string }
  | { kind: 'error'; text: string }
  | { kind: 'setup'; reason: 'photo' | 'text' }
  | { kind: 'summary' }
  | { kind: 'help' }
  | { kind: 'empty' };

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

export function answer(text: string, foods: Food[], time: string): ChatReply {
  const t = norm(text);
  if (!t) return { kind: 'empty' };
  if (SUMMARY_RE.test(t)) return { kind: 'summary' };
  if (HELP_RE.test(t) && t.split(' ').length <= 4) return { kind: 'help' };
  // "quantas calorias tem 2 colheres de arroz?" → só a parte dos alimentos
  const foodText = t.replace(/\b(quantas? (calorias|kcal|proteinas?)|qual (o valor|as calorias)|tem|em|de calorias|kcal)\b\s*/g, ' ');
  const parsed = parseMealText(foodText, foods);
  const items = parsed.filter((p) => p.matched);
  const unknown = parsed.filter((p) => !p.matched).map((p) => p.name);
  if (!items.length && !unknown.length) return { kind: 'empty' };
  return { kind: 'meal', items, unknown, total: sumItems(items), mealName: guessMealName(text, time), source: 'local' };
}

/** A base local não resolveu tudo → vale a pena perguntar à IA (se configurada). */
export const needsAi = (r: ChatReply) => r.kind === 'empty' || (r.kind === 'meal' && r.unknown.length > 0);

/** Monta a resposta a partir dos itens devolvidos pela IA. */
export function aiReply(items: ParsedItem[], comment: string, text: string, time: string): ChatReply {
  return { kind: 'meal', items, unknown: [], total: sumItems(items), mealName: guessMealName(text, time), source: 'ia', comment };
}

/** Remove os campos auxiliares do parser antes de salvar. */
export const toFoodItems = (items: ParsedItem[]): FoodItem[] => items.map(({ matched: _m, raw: _r, confidence: _c, ...it }) => it);
