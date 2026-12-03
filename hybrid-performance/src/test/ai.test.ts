import { describe, it, expect, vi, afterEach } from 'vitest';
import { analyzeMeal, setApiKey, hasApiKey, aiErrorMessage } from '../lib/ai';
import { FOOD_SEED } from '../db/foods';
import type { Food } from '../db/types';

const foods = FOOD_SEED.map((f, i) => ({ id: String(i), createdAt: 0, updatedAt: 0, sync: 0 as const, ...f })) as Food[];
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const message = (json: unknown, stop_reason = 'end_turn') => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, stop_sequence: null,
  content: [{ type: 'text', text: JSON.stringify(json) }], usage: { input_tokens: 10, output_tokens: 10 },
});

afterEach(() => { vi.unstubAllGlobals(); setApiKey(''); });

describe('IA (foto do prato)', () => {
  it('guarda a chave só no aparelho', () => {
    expect(hasApiKey()).toBe(false);
    setApiKey('sk-ant-test');
    expect(hasApiKey()).toBe(true);
  });

  it('envia a foto e usa os valores da base quando o alimento existe', async () => {
    setApiKey('sk-ant-test');
    const fetchMock = vi.fn(async () => reply(message({
      comment: 'Prato com arroz, feijão e coxinha.',
      items: [
        { name: 'Arroz', base_name: 'Arroz branco cozido', grams: 150, portion: '6 colheres de sopa', kcal_100g: 999, protein_100g: 0, carbs_100g: 0, fat_100g: 0, confidence: 'média' },
        { name: 'Farofa de banana', base_name: '', grams: 40, portion: '2 colheres de sopa', kcal_100g: 400, protein_100g: 2, carbs_100g: 70, fat_100g: 12, confidence: 'baixa' },
        { name: 'Nada', base_name: '', grams: 0, portion: '', kcal_100g: 0, protein_100g: 0, carbs_100g: 0, fat_100g: 0, confidence: 'baixa' },
      ],
    })));
    vi.stubGlobal('fetch', fetchMock);
    const r = await analyzeMeal({ imageDataUrl: 'data:image/jpeg;base64,QUJD' }, foods);
    expect(r.comment).toMatch(/coxinha/);
    expect(r.items.map((i) => [i.name, i.grams, i.kcal])).toEqual([['Arroz branco cozido', 150, 192], ['Farofa de banana', 40, 160]]);
    expect(r.items[1].note).toMatch(/fora da base/);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/\/v1\/messages/);
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.fallbacks).toBe('default');
    expect(body.messages[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } });
    expect(body.system[0].text).toMatch(/Coxinha de frango\|283/);
  });

  it('explica erro de chave inválida', async () => {
    setApiKey('sk-ant-bad');
    vi.stubGlobal('fetch', vi.fn(async () => reply({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401)));
    const e = await analyzeMeal({ text: 'um prato' }, foods).catch((x) => x);
    expect(aiErrorMessage(e)).toMatch(/Chave da IA inválida/);
  });

  it('sem chave não chama a API', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    await expect(analyzeMeal({ text: 'x' }, foods)).rejects.toThrow(/chave/);
    expect(f).not.toHaveBeenCalled();
  });
});
