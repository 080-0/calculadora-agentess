import Anthropic from '@anthropic-ai/sdk';
import type { Food } from '../db/types';
import { itemFromFood, norm, type ParsedItem } from './nutrition';
import { getApiKey } from './ai-key';
export { getApiKey, setApiKey, hasApiKey } from './ai-key';

/**
 * IA opcional (Claude) para ler fotos de pratos e entender frases que a base local não reconhece.
 * A chave da API fica SOMENTE neste aparelho (localStorage) — não vai para o backup nem para a nuvem.
 * A chamada sai direto do navegador para a API da Anthropic.
 */
const MODEL = 'claude-opus-5-5';

export interface AiMealResult { items: ParsedItem[]; comment: string }

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'comment'],
  properties: {
    comment: { type: 'string', description: 'Uma frase curta em português para o usuário (ex.: o que foi identificado, dúvidas sobre a porção).' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'base_name', 'grams', 'portion', 'kcal_100g', 'protein_100g', 'carbs_100g', 'fat_100g', 'confidence'],
        properties: {
          name: { type: 'string', description: 'Nome do alimento em português.' },
          base_name: { type: 'string', description: 'Nome EXATO do alimento na base fornecida, ou "" se nenhum corresponder.' },
          grams: { type: 'number', description: 'Quantidade estimada em gramas (ou ml).' },
          portion: { type: 'string', description: 'Como a porção foi estimada, ex.: "3 colheres de sopa", "1 unidade média", "metade do prato".' },
          kcal_100g: { type: 'number' }, protein_100g: { type: 'number' }, carbs_100g: { type: 'number' }, fat_100g: { type: 'number' },
          confidence: { type: 'string', enum: ['alta', 'média', 'baixa'] },
        },
      },
    },
  },
} as const;

function systemPrompt(foods: Food[]) {
  const base = foods.map((f) => `${f.name}|${f.kcal}|${f.p}|${f.c}|${f.f}${f.unitName ? `|${f.unitName}≈${f.unitGrams}g` : ''}`).join('\n');
  return `Você é o assistente de nutrição de um app pessoal brasileiro. O usuário descreve ou fotografa o que comeu e você identifica cada alimento e estima a quantidade em gramas.

Regras:
- Separe o prato em alimentos individuais (ex.: arroz, feijão, bife, salada), um item por alimento.
- Use medidas caseiras brasileiras: colher de sopa cheia de arroz ≈ 25 g, colher de servir ≈ 45 g, concha de feijão ≈ 100 g, unidade de coxinha ≈ 80 g, pão francês ≈ 50 g.
- Em fotos, estime a porção pelo tamanho no prato (prato raso ≈ 26 cm) e pelos talheres visíveis. Se algo estiver encoberto ou ambíguo, diga isso no comentário.
- Quando o alimento existir na base abaixo, copie o nome exatamente em base_name e use os valores dela. Caso contrário, deixe base_name vazio e informe valores por 100 g da tabela TACO ou de rótulos típicos.
- Se não houver comida na imagem ou no texto, devolva items vazio e explique no comentário.
- Seja realista; não arredonde tudo para cima nem para baixo.

Base de alimentos (nome|kcal|proteína|carboidrato|gordura por 100 g|medida):
${base}`;
}

/** Envia texto e/ou foto (data URL JPEG) para o Claude e converte a resposta em itens de refeição. */
export async function analyzeMeal(input: { text?: string; imageDataUrl?: string }, foods: Food[]): Promise<AiMealResult> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Configure a chave da IA para usar fotos.');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.imageDataUrl) {
    const [, mime, data] = input.imageDataUrl.match(/^data:(image\/[a-z]+);base64,(.*)$/) ?? [];
    if (!data) throw new Error('Imagem inválida');
    content.push({ type: 'image', source: { type: 'base64', media_type: mime as 'image/jpeg', data } });
  }
  content.push({ type: 'text', text: input.text?.trim() || 'Identifique os alimentos desta foto e estime as quantidades.' });

  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> } },
    system: [{ type: 'text', text: systemPrompt(foods), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason === 'refusal') throw new Error('A IA não conseguiu analisar este pedido.');
  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  let parsed: { comment: string; items: { name: string; base_name: string; grams: number; portion: string; kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number; confidence: ParsedItem['confidence'] }[] };
  try { parsed = JSON.parse(text); } catch { throw new Error('Resposta da IA incompleta. Tente de novo.'); }

  const byName = new Map(foods.map((f) => [norm(f.name), f]));
  const items: ParsedItem[] = parsed.items.filter((i) => i.grams > 0).map((i) => {
    const base = i.base_name ? byName.get(norm(i.base_name)) : undefined;
    const src = base ?? { name: i.name, kcal: i.kcal_100g, p: i.protein_100g, c: i.carbs_100g, f: i.fat_100g };
    const note = `${i.portion} · IA${base ? '' : ' (valores estimados, fora da base)'}`;
    return { ...itemFromFood(src, i.grams, true, note), matched: true, raw: i.name, confidence: i.confidence };
  });
  return { items, comment: parsed.comment };
}

/** Mensagem amigável para erros da API. */
export function aiErrorMessage(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Chave da IA inválida. Confira em ⚙️ e salve de novo.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'A chave não tem permissão para usar este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Muitas análises seguidas. Espere um pouco e tente de novo.';
  if (e instanceof Anthropic.BadRequestError && /credit|billing/i.test(e.message)) return 'Sem créditos na conta da API da Anthropic.';
  if (e instanceof Anthropic.APIConnectionError) return 'Sem conexão com a internet para usar a IA.';
  if (e instanceof Anthropic.APIError) return `Erro da IA (${e.status ?? '?'}). Tente de novo.`;
  return e instanceof Error ? e.message : 'Erro desconhecido na IA.';
}
