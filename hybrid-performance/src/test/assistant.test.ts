import { describe, it, expect } from 'vitest';
import Dexie from 'dexie';
import { HybridDB, _setDb, db, save } from '../db/db';
import type { Food, MealLog, MealShortcut } from '../db/types';
import { FOOD_SEED } from '../db/foods';
import { catalogFoods, mergeFoods } from '../db/catalog';
import { TACO } from '../db/catalog/taco';
import { REGIONAL } from '../db/catalog/regional';
import { parseMealText, countable, toFoodItems, type ParsedItem } from '../lib/interpreter';
import { answer, applyCorrection, detectCorrection, isPartial, parseImport, personalFoodFrom, totalOf, IMPORT_PROMPT, type MealReply } from '../lib/diet-chat';
import { seedShortcuts } from '../db/seed';

const base = { createdAt: 0, updatedAt: 0, sync: 0 as const };
const dbFoods = FOOD_SEED.map((f, i) => ({ id: 'db' + i, ...base, ...f })) as Food[];
const foods = mergeFoods(dbFoods);
const parse = (t: string) => parseMealText(t, foods);
const brief = (items: ParsedItem[]) => items.map((i) => ({ name: i.name, grams: i.grams, included: !!i.included, matched: i.matched }));
const meal = (t: string) => answer(t, foods, '12:00') as MealReply;
const correct = (m: MealReply, t: string) => {
  const r = answer(t, foods, '12:00', m);
  expect(r.kind).toBe('meal');
  return r as MealReply;
};

describe('catálogo embutido (TACO + regional)', () => {
  it('carrega a TACO completa e todos os itens regionais com valores válidos', () => {
    expect(TACO.length).toBe(591);
    const cat = catalogFoods();
    expect(cat.length).toBe(TACO.length + REGIONAL.filter((d) => d.aliases.length).length);
    for (const f of cat) {
      expect(Number.isFinite(f.kcal) && f.kcal >= 0, f.name).toBe(true);
      expect([f.p, f.c, f.f].every((x) => Number.isFinite(x) && x >= 0), f.name).toBe(true);
      expect(f.source, f.name).toBeTruthy();
    }
    // ids únicos
    expect(new Set(cat.map((f) => f.id)).size).toBe(cat.length);
  });
  it('receitas são calculadas a partir dos ingredientes (sem valores inventados)', () => {
    const recipes = REGIONAL.filter((d) => d.recipe);
    expect(recipes.length).toBeGreaterThan(20);
    expect(REGIONAL.every((d) => !!d.taco !== !!d.recipe)).toBe(true);
  });
});

describe('interpretador local — frases obrigatórias', () => {
  it('“1 espeto de frango 1 de carne e 4 colheres de baião de 2”', () => {
    const r = parse('1 espeto de frango 1 de carne e 4 colheres de baião de 2');
    expect(r.map((i) => i.name)).toEqual(['Espetinho de frango (na brasa)', 'Espetinho de carne (na brasa)', 'Baião de dois']);
    expect(r.map((i) => i.grams)).toEqual([90, 100, 100]);
    expect(r[1].note).toMatch(/entendido como espetinho de carne/);
  });
  it('“1 espetinho de coxinha e 1 de queijo coalho”', () => {
    expect(parse('1 espetinho de coxinha e 1 de queijo coalho').map((i) => i.name)).toEqual(['Espetinho de coxinha da asa (na brasa)', 'Espetinho de queijo coalho']);
  });
  it('“1 pratinho de creme de galinha com arroz” — arroz já vem no pratinho', () => {
    const r = parse('1 pratinho de creme de galinha com arroz');
    expect(brief(r)).toEqual([
      { name: 'Pratinho de creme de galinha', grams: 330, included: false, matched: true },
      { name: 'Arroz branco (do pratinho)', grams: 0, included: true, matched: true },
    ].map((x, i) => (i === 1 ? { ...x, name: r[1].name } : x)));
    expect(r[1].note).toMatch(/já incluído/);
    expect(countable(r)).toHaveLength(1);
  });
  it('“1 pratinho misto com vatapá e creme de galinha”', () => {
    const r = parse('1 pratinho misto com vatapá e creme de galinha');
    expect(r[0].name).toBe('Pratinho misto');
    expect(r.slice(1).every((i) => i.included)).toBe(true);
    expect(r).toHaveLength(3);
  });
  it('“2 carioquinhas com ovo”', () => {
    const r = parse('2 carioquinhas com ovo');
    expect(r).toHaveLength(1);
    expect(r[0].name).toMatch(/Pão com ovo/);
    expect(r[0].qty).toBe(2);
  });
  it('“Cuscuz com carne de sol”', () => {
    expect(parse('Cuscuz com carne de sol').map((i) => i.name)).toEqual([expect.stringMatching(/^Cuscuz/), expect.stringMatching(/^Carne de sol/)]);
  });
  it('“Baião cremoso com carne na nata”', () => {
    expect(parse('Baião cremoso com carne na nata').map((i) => i.name)).toEqual([expect.stringMatching(/Baião cremoso/), expect.stringMatching(/na nata/i)]);
  });
  it('“Açaí com paçoca e doce de leite”', () => {
    expect(parse('Açaí com paçoca e doce de leite').map((i) => i.name)).toEqual([expect.stringMatching(/^Açaí/), expect.stringMatching(/Paçoca/), 'Doce de leite']);
  });
  it('“Uma dose de True Vegan”', () => {
    const r = parse('Uma dose de True Vegan');
    expect(r[0].name).toMatch(/True Vegan/);
    expect(r[0].grams).toBe(30);
  });
  it('coxinha frita × coxinha da asa assada', () => {
    const frita = parse('Uma coxinha frita')[0];
    const asa = parse('Uma coxinha da asa assada')[0];
    expect(frita.name).toMatch(/Coxinha de frango \(frita/);
    expect(asa.name).toMatch(/Coxinha da asa assada/);
    expect(frita.kcal).not.toBe(asa.kcal);
  });
  it('“Metade de um pratinho”', () => {
    const r = parse('Metade de um pratinho');
    expect(r[0].name).toBe('Pratinho misto');
    expect(r[0].grams).toBe(170);
  });
  it('“Adiciona mais duas colheres de arroz” (sozinho = 2 colheres)', () => {
    const r = parse('Adiciona mais duas colheres de arroz');
    expect(r).toHaveLength(1);
    expect(r[0].name).toMatch(/Arroz/);
    expect(r[0].grams).toBe(50);
  });
  it('corrige digitação e expressões regionais', () => {
    expect(parse('150g de frnago')[0].name).toMatch(/frango/i);
    expect(parse('1 churrasquinho de carne e um refri').map((i) => i.name)).toEqual(['Espetinho de carne (na brasa)', expect.stringMatching(/Refrigerante/)]);
    expect(parse('2 colheres de macaxeira')[0].name).toMatch(/Macaxeira|Mandioca/);
  });
  it('nenhum alimento é ignorado: desconhecido volta marcado e o total fica parcial', () => {
    const r = meal('2 espetinhos de carne e 1 porção de xyzqwk');
    expect(r.items).toHaveLength(2);
    expect(r.items[1].matched).toBe(false);
    expect(r.items[1].note).toMatch(/Não encontrei/);
    expect(isPartial(r.items)).toBe(true);
    expect(totalOf(r.items).kcal).toBe(r.items[0].kcal);
    // cada trecho da frase aparece na resposta
    for (const [t, n] of [['1 espeto de frango 1 de carne e 4 colheres de baião de 2', 3], ['arroz, feijão, farofa e vinagrete', 4], ['cuscuz com ovo e café', 3], ['tapioca, suco de caju e 2 bananas', 3]] as const) {
      expect(parse(t).length, t).toBe(n);
    }
  });
});

describe('correções conversando', () => {
  it('reconhece as frases de correção', () => {
    expect(detectCorrection('Era coxinha da asa.')).toEqual({ op: 'replace', text: 'coxinha da asa' });
    expect(detectCorrection('Acrescenta duas colheres de baião.')).toEqual({ op: 'add', text: 'duas colheres de baiao' });
    expect(detectCorrection('Retira a farofa.')).toEqual({ op: 'remove', target: 'farofa' });
    expect(detectCorrection('Na verdade foram dois espetinhos.')).toEqual({ op: 'qty', qty: 2, target: 'espetinhos' });
    expect(detectCorrection('troca o frango por carne de sol')).toEqual({ op: 'replace', target: 'frango', text: 'carne de sol' });
    expect(detectCorrection('2 colheres de arroz')).toBeNull();
  });
  it('“Era coxinha da asa.” troca o item e sugere aprender', () => {
    const r = correct(meal('uma coxinha'), 'Era coxinha da asa.');
    expect(r.items.map((i) => i.name)).toEqual([expect.stringMatching(/Coxinha da asa/)]);
    expect(r.learn?.said).toBe('coxinha');
  });
  it('“Acrescenta duas colheres de baião.” soma no item existente (sem duplicar)', () => {
    const r = correct(meal('1 espeto de frango 1 de carne e 4 colheres de baião de 2'), 'Acrescenta duas colheres de baião.');
    expect(r.items).toHaveLength(3);
    expect(r.items[2].grams).toBe(150);
  });
  it('“Adiciona mais duas colheres de arroz” depois de uma refeição', () => {
    const r = correct(meal('3 colheres de arroz e 100g de frango'), 'Adiciona mais duas colheres de arroz');
    expect(r.items.map((i) => i.grams)).toEqual([125, 100]);
  });
  it('“Retira a farofa.”', () => {
    const r = correct(meal('arroz, feijão e farofa'), 'Retira a farofa.');
    expect(r.items.map((i) => i.name).some((n) => /farofa/i.test(n))).toBe(false);
    expect(r.items).toHaveLength(2);
  });
  it('“Na verdade foram dois espetinhos.”', () => {
    const m = meal('1 espetinho de carne');
    const r = correct(m, 'Na verdade foram dois espetinhos.');
    expect(r.items[0].grams).toBe(200);
    expect(r.items[0].kcal).toBe(m.items[0].kcal * 2);
  });
  it('“troca o frango por carne de sol” mantém a quantidade', () => {
    const r = correct(meal('3 colheres de arroz e 100g de frango'), 'troca o frango por carne de sol');
    expect(r.items[1].name).toMatch(/Carne de sol/);
    expect(r.items[1].grams).toBe(100);
  });
  it('item inexistente → aviso, sem mexer na refeição', () => {
    const m = meal('1 espetinho de carne');
    const r = applyCorrection(m, { op: 'remove', target: 'farofa' }, foods);
    expect('error' in r).toBe(true);
  });
});

describe('importar análise nutricional', () => {
  it('lê JSON (no formato do prompt), calcula pela base o que vier sem kcal e marca o que faltar', () => {
    const txt = 'Aqui está:\n```json\n{"refeicao":"Almoço","itens":[{"alimento":"Arroz branco cozido","quantidade":"4 colheres de sopa","gramas":100,"kcal":128,"proteina_g":2.5,"carboidrato_g":28.1,"gordura_g":0.2},{"alimento":"Feijão","gramas":80},{"alimento":"Molho","observacao":"não deu para ver"}],"total":{"kcal":250}}\n```';
    const r = parseImport(txt, foods, '12:00')!;
    expect(r.mealName).toBe('Almoço');
    expect(r.items).toHaveLength(3);
    expect(r.items[0]).toMatchObject({ name: 'Arroz branco cozido', grams: 100, kcal: 128, p: 2.5, matched: true });
    expect(r.items[1].matched).toBe(true);
    expect(r.items[1].note).toMatch(/base local/);
    expect(r.items[2].matched).toBe(false);
    expect(r.statedTotal).toBe(250);
  });
  it('lê tabela markdown e lista', () => {
    const tab = '| Alimento | Quantidade | kcal | Proteína (g) | Carboidratos (g) | Gorduras (g) |\n|---|---|---|---|---|---|\n| Baião de dois | 150 g | 240 | 9 | 30 | 8 |\n| Espetinho de carne | 100 g | 220 | 30 | 0 | 11 |\n| **Total** | | 460 | | | |';
    const t = parseImport(tab, foods, '12:00')!;
    expect(t.items.map((i) => [i.name, i.grams, i.kcal, i.p, i.c, i.f])).toEqual([['Baião de dois', 150, 240, 9, 30, 8], ['Espetinho de carne', 100, 220, 30, 0, 11]]);
    expect(t.statedTotal).toBe(460);
    const list = '- Arroz branco (100 g): 128 kcal, P 2,5 g, C 28 g, G 0,2 g\n- Frango grelhado 120 g – 190 kcal | proteína: 38 g | carboidratos: 0 g | gorduras: 4 g';
    const l = parseImport(list, foods, '12:00')!;
    expect(l.items.map((i) => [i.name, i.grams, i.kcal, i.p, i.c, i.f])).toEqual([['Arroz branco', 100, 128, 2.5, 28, 0.2], ['Frango grelhado', 120, 190, 38, 0, 4]]);
  });
  it('o prompt pede JSON e todos os alimentos', () => {
    expect(IMPORT_PROMPT).toMatch(/JSON/);
    expect(IMPORT_PROMPT).toMatch(/TODOS/);
  });
});

describe('memória e persistência', () => {
  it('referência pessoal tem prioridade sobre a base', () => {
    const it0 = parse('1 espetinho de carne')[0];
    const mine = { id: 'mine', ...base, ...personalFoodFrom({ ...it0, grams: 130, kcal: 330 }, 'Meu espetinho de carne', ['espetinho de carne']) } as Food;
    const r = parseMealText('2 espetinhos de carne', mergeFoods([mine, ...dbFoods]));
    expect(r[0].name).toBe('Meu espetinho de carne');
    expect(r[0].grams).toBe(260);
    expect(r[0].kcal).toBe(660);
    expect(parseMealText('meu espetinho de carne', mergeFoods([mine, ...dbFoods]))[0].grams).toBe(130);
  });

  it('registros, referências e atalhos continuam lá depois de fechar e abrir o app', async () => {
    const name = 'persist-' + Math.random();
    _setDb(new HybridDB(name));
    const log = await save<MealLog>('mealLogs', { date: '2026-12-03', time: '12:00', name: 'Almoço', planMealId: null, items: toFoodItems(parse('1 pratinho misto')), asPlanned: false, source: 'text' });
    const mine = await save<Food>('foods', personalFoodFrom(parse('1 dose de true vegan')[0], 'Minha dose de True Vegan', ['minha dose']) as Food);
    const sc = await save<MealShortcut>('mealShortcuts', { name: 'Churrasquinho habitual', items: toFoodItems(parse('1 espetinho de carne, 1 espetinho de coxinha, 4 colheres de baião')), order: 0 });
    // correção depois de registrar: mesmo id, sem duplicar
    await save<MealLog>('mealLogs', { ...log, items: toFoodItems(parse('meio pratinho')) });
    db.close();

    const reopened = new HybridDB(name);
    _setDb(reopened);
    const logs = await reopened.mealLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0].items[0].grams).toBe(170);
    expect((await reopened.foods.get(mine.id))?.personal).toBe(true);
    expect((await reopened.mealShortcuts.get(sc.id))?.items).toHaveLength(3);
    reopened.close();
  });

  it('atualizar o banco para a versão nova preserva os dados antigos', async () => {
    const name = 'upgrade-' + Math.random();
    const v1 = new Dexie(name);
    v1.version(1).stores({ mealLogs: 'id, date, planMealId, updatedAt, sync', foods: 'id, name, barcode, updatedAt, sync', photos: 'id, date, updatedAt, sync', meta: 'key' });
    await v1.table('mealLogs').put({ id: 'old', date: '2026-11-30', time: '08:00', name: 'Café', planMealId: null, items: [], asPlanned: false, source: 'manual', ...base });
    v1.close();
    const v2 = new HybridDB(name);
    _setDb(v2);
    expect((await v2.mealLogs.get('old'))?.name).toBe('Café');
    expect(await v2.mealShortcuts.count()).toBe(0);
    // atalhos padrão são criados uma vez só, com ids fixos
    await v2.dietMeals.put({ id: 'm1', name: 'Almoço (empresa)', time: '11:30', items: toFoodItems(parse('200 g de arroz')), order: 0, ...base });
    const n = await seedShortcuts((t) => toFoodItems(parse(t)));
    expect(n).toBeGreaterThanOrEqual(5);
    expect(await seedShortcuts((t) => toFoodItems(parse(t)))).toBe(0);
    const names = (await v2.mealShortcuts.toArray()).map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(['Almoço na empresa', 'Churrasquinho habitual', 'Pratinho', 'Açaí', 'Pós-treino']));
    const churras = await v2.mealShortcuts.get('sc:churrasquinho');
    expect(churras?.items.map((i) => i.name)).toEqual(['Espetinho de carne (na brasa)', 'Espetinho de coxinha da asa (na brasa)', 'Baião de dois']);
    v2.close();
  });
});
