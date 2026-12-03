import { db, uid, getMeta, setMeta } from './db';
import type * as T from './types';
import { FOOD_SEED, FOOD_SEED_VERSION } from './foods';
import { iso } from '../lib/date';

const stamp = () => ({ createdAt: Date.now(), updatedAt: Date.now(), sync: 0 as const });

interface ExSeed { key: string; name: string; group: string; load: T.LoadType; rest: number; how: string }
export const EXERCISE_SEED: ExSeed[] = [
  // A — Pernas e abdômen
  { key: 'agachamento', name: 'Agachamento livre', group: 'Quadríceps / Glúteos', load: 'total', rest: 150, how: 'Pés na largura dos ombros, desça controlando com tronco firme e joelhos alinhados aos pés. Suba empurrando o chão.' },
  { key: 'legpress', name: 'Leg press 45°', group: 'Quadríceps / Glúteos', load: 'machine', rest: 120, how: 'Lombar apoiada, pés no centro da plataforma. Desça até ~90° de joelho sem tirar o quadril do banco.' },
  { key: 'stiff', name: 'Stiff com halteres', group: 'Posterior de coxa', load: 'per_dumbbell', rest: 120, how: 'Joelhos levemente flexionados, leve o quadril para trás com coluna neutra até alongar o posterior. Volte contraindo glúteos.' },
  { key: 'extensora', name: 'Cadeira extensora', group: 'Quadríceps', load: 'machine', rest: 90, how: 'Ajuste o eixo ao joelho. Estenda totalmente, segure 1 s e desça devagar.' },
  { key: 'flexora', name: 'Mesa flexora', group: 'Posterior de coxa', load: 'machine', rest: 90, how: 'Quadril colado no banco. Flexione os joelhos até o máximo e retorne controlando.' },
  { key: 'panturrilha', name: 'Panturrilha sentada', group: 'Panturrilhas', load: 'machine', rest: 60, how: 'Amplitude completa: alongue embaixo, pause e suba até a ponta dos pés.' },
  { key: 'abdpolia', name: 'Abdominal na polia', group: 'Abdômen', load: 'machine', rest: 60, how: 'Ajoelhado, corda junto à cabeça. Flexione a coluna levando o tronco ao chão, sem puxar com os braços.' },
  // B — Peito, ombros, tríceps
  { key: 'supinoinclhalter', name: 'Supino inclinado com halteres', group: 'Peito', load: 'per_dumbbell', rest: 120, how: 'Banco a 30°. Escápulas retraídas, desça os halteres até a linha do peito e empurre convergindo.' },
  { key: 'supinomaquina', name: 'Supino reto na máquina', group: 'Peito', load: 'machine', rest: 120, how: 'Pegadas na altura do meio do peito. Empurre sem tirar as costas do encosto e retorne controlando.' },
  { key: 'crossalta', name: 'Crossover na polia alta', group: 'Peito', load: 'machine', rest: 90, how: 'Um passo à frente, cotovelos levemente flexionados. Traga as mãos para baixo e para a frente, apertando o peito.' },
  { key: 'arnold', name: 'Arnold press', group: 'Ombros', load: 'per_dumbbell', rest: 90, how: 'Inicie com palmas para você na altura do queixo; gire e empurre acima da cabeça.' },
  { key: 'elevlatpolia', name: 'Elevação lateral na polia baixa', group: 'Ombros', load: 'machine', rest: 60, how: 'Cabo cruzando à frente do corpo. Eleve o braço lateralmente até a altura do ombro.' },
  { key: 'tricepscorda', name: 'Tríceps corda', group: 'Tríceps', load: 'machine', rest: 60, how: 'Cotovelos fixos ao lado do corpo. Estenda e abra a corda no final.' },
  { key: 'tricepsfrances', name: 'Tríceps francês na polia', group: 'Tríceps', load: 'machine', rest: 60, how: 'De costas para a polia, braços acima da cabeça. Estenda os cotovelos mantendo-os apontados para a frente.' },
  // C — Costas e bíceps
  { key: 'puxada', name: 'Puxada frontal', group: 'Costas', load: 'machine', rest: 120, how: 'Pegada pronada um pouco mais aberta que os ombros. Puxe a barra até a parte alta do peito, cotovelos para baixo.' },
  { key: 'remadaarticulada', name: 'Remada articulada com apoio peitoral', group: 'Costas', load: 'machine', rest: 120, how: 'Peito apoiado, puxe levando os cotovelos para trás e junte as escápulas.' },
  { key: 'remadabaixa', name: 'Remada baixa', group: 'Costas', load: 'machine', rest: 90, how: 'Tronco estável e ereto. Puxe o triângulo até o abdômen, sem balançar.' },
  { key: 'pullover', name: 'Pullover na polia', group: 'Costas', load: 'machine', rest: 60, how: 'Braços quase estendidos, leve a barra/corda da altura da cabeça até as coxas contraindo o dorsal.' },
  { key: 'facepull', name: 'Face pull', group: 'Ombros (posterior)', load: 'machine', rest: 60, how: 'Corda na altura do rosto. Puxe em direção à testa abrindo os cotovelos e girando os ombros para fora.' },
  { key: 'scott', name: 'Rosca Scott', group: 'Bíceps', load: 'total', rest: 90, how: 'Braços apoiados no banco Scott. Flexione sem tirar os cotovelos do apoio e desça até quase estender.' },
  { key: 'roscainclinado', name: 'Rosca no banco inclinado', group: 'Bíceps', load: 'per_dumbbell', rest: 60, how: 'Banco a ~45°, braços pendurados. Flexione supinando sem mover os ombros.' },
  // D — Superiores completo
  { key: 'supinoretohalter', name: 'Supino reto com halteres', group: 'Peito', load: 'per_dumbbell', rest: 120, how: 'Escápulas retraídas, pés firmes. Desça até alongar o peito e empurre.' },
  { key: 'crossbaixa', name: 'Crossover na polia baixa', group: 'Peito', load: 'machine', rest: 60, how: 'Polias baixas, traga as mãos de baixo para cima até a altura do peito.' },
  { key: 'pulleyart', name: 'Pulley articulado', group: 'Costas', load: 'machine', rest: 90, how: 'Puxe as alças em direção ao peito com o tronco estável, cotovelos para baixo.' },
  { key: 'remadaunilateral', name: 'Remada unilateral com halter', group: 'Costas', load: 'per_dumbbell', rest: 60, how: 'Mão e joelho apoiados no banco. Puxe o halter em direção ao quadril.' },
  { key: 'elevlathalter', name: 'Elevação lateral com halteres', group: 'Ombros', load: 'per_dumbbell', rest: 60, how: 'Leve flexão de cotovelo; eleve até a altura dos ombros sem usar impulso.' },
  { key: 'martelo', name: 'Rosca martelo', group: 'Bíceps', load: 'per_dumbbell', rest: 60, how: 'Pegada neutra, cotovelos junto ao corpo, flexione sem balançar.' },
  { key: 'tricepsbarra', name: 'Tríceps na polia com barra', group: 'Tríceps', load: 'machine', rest: 60, how: 'Cotovelos fixos, estenda totalmente e volte até ~90°.' },
  { key: 'abdreverso', name: 'Abdominal reverso', group: 'Abdômen', load: 'bodyweight', rest: 60, how: 'Deitado, eleve o quadril do chão trazendo os joelhos ao peito, controlando a descida.' },
];

const TEMPLATES: { code: string; name: string; items: [string, number, number, number][] }[] = [
  { code: 'A', name: 'Pernas e abdômen', items: [['agachamento', 3, 6, 10], ['legpress', 3, 10, 12], ['stiff', 3, 8, 12], ['extensora', 2, 12, 15], ['flexora', 3, 10, 12], ['panturrilha', 4, 12, 20], ['abdpolia', 3, 12, 15]] },
  { code: 'B', name: 'Peito, ombros e tríceps', items: [['supinoinclhalter', 4, 8, 10], ['supinomaquina', 3, 8, 12], ['crossalta', 3, 12, 15], ['arnold', 3, 8, 12], ['elevlatpolia', 3, 12, 15], ['tricepscorda', 3, 10, 12], ['tricepsfrances', 3, 10, 15]] },
  { code: 'C', name: 'Costas e bíceps', items: [['puxada', 3, 8, 12], ['remadaarticulada', 3, 8, 12], ['remadabaixa', 3, 10, 12], ['pullover', 2, 12, 15], ['facepull', 3, 12, 15], ['scott', 3, 8, 12], ['roscainclinado', 3, 10, 12]] },
  { code: 'D', name: 'Superiores completo', items: [['supinoretohalter', 3, 8, 12], ['crossbaixa', 3, 12, 15], ['pulleyart', 3, 8, 12], ['remadaunilateral', 3, 10, 12], ['elevlathalter', 4, 12, 15], ['martelo', 3, 10, 12], ['tricepsbarra', 3, 10, 12], ['abdreverso', 3, 12, 15]] },
];

function foodItem(name: string, grams: number): T.FoodItem {
  const f = FOOD_SEED.find((x) => x.name === name)!;
  const k = grams / 100;
  return { name: f.name, grams, kcal: Math.round(f.kcal * k), p: +(f.p * k).toFixed(1), c: +(f.c * k).toFixed(1), f: +(f.f * k).toFixed(1), estimated: true };
}

export function defaultProfile(): T.Profile {
  return {
    id: 'me', ...stamp(),
    name: '', age: 31, heightCm: 183, startWeight: 81,
    goal: 'Hipertrofia, recomposição corporal e redução da gordura abdominal',
    health: 'Intolerância à lactose e síndrome do intestino irritável (SII)',
    supplement: 'True Vegan',
    wakeTime: '04:30',
    // dom, seg, ter, qua, qui, sex, sáb
    kcalByWeekday: [2200, 2300, 2600, 2200, 2600, 2300, 2700],
    proteinTarget: 160, carbTarget: 280, fatTarget: 70,
    waterTargetMl: 3000,
    weeklyTargets: { strength: 4, run: 3, cardio: 1 },
    theme: 'dark', defaultRestSec: 90,
    adaptationStart: null, adaptationWeeks: 2,
    fastingEnabled: false, achievementsEnabled: true, lastBackupAt: null,
  };
}

export async function seedIfEmpty() {
  if (await getMeta('seeded', false)) return;
  await db.transaction('rw', db.tables, async () => {
    if (!(await db.profile.get('me'))) await db.profile.put(defaultProfile());

    const exIds: Record<string, string> = {};
    for (const e of EXERCISE_SEED) {
      const id = uid();
      exIds[e.key] = id;
      await db.exercises.put({ id, ...stamp(), name: e.name, muscleGroup: e.group, instructions: e.how, loadType: e.load, restSec: e.rest, image: null });
    }
    const tIds: Record<string, string> = {};
    for (const [i, t] of TEMPLATES.entries()) {
      const id = uid();
      tIds[t.code] = id;
      await db.templates.put({
        id, ...stamp(), code: t.code, name: t.name, order: i,
        items: t.items.map(([k, sets, repMin, repMax]) => ({ exerciseId: exIds[k], sets, repMin, repMax })),
      });
    }
    const from = '2000-01-01';
    const slot = (weekday: number, time: string, period: T.PlanSlot['period'], kind: T.PlanSlot['kind'], label: string, templateId: string | null = null, optional = false): T.PlanSlot =>
      ({ id: uid(), ...stamp(), weekday, time, period, kind, label, templateId, optional, validFrom: from, validTo: null });
    const slots = [
      slot(1, '05:00', 'manhã', 'strength', 'Treino A — Pernas e abdômen', tIds.A),
      slot(2, '05:30', 'manhã', 'run', 'Corrida'),
      slot(2, '19:00', 'noite', 'strength', 'Treino B — Peito, ombros e tríceps', tIds.B),
      slot(3, '', '', 'cardio', 'Cardio leve (opcional)', null, true),
      slot(4, '05:30', 'manhã', 'run', 'Corrida'),
      slot(4, '19:00', 'noite', 'strength', 'Treino C — Costas e bíceps', tIds.C),
      slot(5, '05:00', 'manhã', 'strength', 'Treino D — Superiores completo', tIds.D),
      slot(6, '06:00', 'manhã', 'run', 'Longão de corrida'),
    ];
    await db.planSlots.bulkPut(slots);

    const meals: [string, string, T.FoodItem[], string?][] = [
      ['Pré-treino', '04:30', [foodItem('Banana prata', 90), foodItem('Café sem açúcar', 100)], 'Água à vontade. Café opcional.'],
      ['Café da manhã', '06:15', [foodItem('Ovo inteiro', 200), foodItem('Cuscuz de milho cozido', 150), foodItem('Kiwi', 75)], 'Alternativa: 80 g de goma de tapioca no lugar do cuscuz; mamão no lugar do kiwi.'],
      ['Lanche da manhã', '09:00', [foodItem('Banana prata', 90), foodItem('Mix de castanhas', 20), foodItem('Bolacha de arroz', 27)], 'Fruta à escolha. 3 bolachas de arroz.'],
      ['Almoço (empresa)', '11:30', [foodItem('Arroz branco cozido', 225), foodItem('Peito de frango grelhado', 110), foodItem('Legumes cozidos (mix)', 100), foodItem('Azeite de oliva', 5)], '200–250 g de arroz; 100–120 g de carne ou frango conforme disponibilidade. Azeite opcional.'],
      ['Lanche da tarde', '15:30', [foodItem('True Vegan (proteína vegetal)', 30), foodItem('Banana prata', 90), foodItem('Bolacha de arroz', 36), foodItem('Pasta de amendoim integral', 15)], 'True Vegan com água. 4 bolachas de arroz.'],
      ['Jantar', '19:00', [foodItem('Arroz branco cozido', 225), foodItem('Peito de frango grelhado', 200), foodItem('Legumes cozidos (mix)', 100), foodItem('Azeite de oliva', 10)], 'Entre 18h30 e 20h. Frango, carne magra ou peixe. Em dias de treino duplo, acrescente carboidratos antes/depois das atividades.'],
    ];
    await db.dietMeals.bulkPut(meals.map(([name, time, items, notes], order) => ({ id: uid(), ...stamp(), name, time, items, order, notes })));

    await db.foods.bulkPut(FOOD_SEED.map((f) => ({ id: uid(), ...stamp(), ...f })));
    await setMeta('seeded', true);
    await setMeta('foodSeedVersion', FOOD_SEED_VERSION);
    await setMeta('seededAt', iso());
  });
}

/** Adiciona à base local os alimentos novos de FOOD_SEED (por nome), uma vez por versão. Não recria alimentos que o usuário já tem. */
export async function addNewSeedFoods() {
  const v = await getMeta<number>('foodSeedVersion', 1);
  if (v >= FOOD_SEED_VERSION) return 0;
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const have = new Set((await db.foods.toArray()).map((f) => norm(f.name)));
  const missing = FOOD_SEED.filter((f) => !have.has(norm(f.name)));
  if (missing.length) await db.foods.bulkPut(missing.map((f) => ({ id: uid(), ...stamp(), ...f })));
  await setMeta('foodSeedVersion', FOOD_SEED_VERSION);
  return missing.length;
}

/**
 * Atalhos de refeições (uma vez por aparelho; ids fixos para não duplicar na sincronização).
 * Vêm das refeições do plano + combinações regionais. Tudo editável/excluível pelo usuário.
 */
export async function seedShortcuts(parse: (text: string) => T.FoodItem[]) {
  if (await getMeta<boolean>('shortcutsSeeded', false)) return 0;
  const existing = await db.mealShortcuts.count();
  const plan = await db.dietMeals.orderBy('order').toArray();
  const rename: Record<string, string> = { 'Almoço (empresa)': 'Almoço na empresa', 'Lanche da tarde': 'Lanche com True Vegan', 'Jantar': 'Jantar habitual' };
  const rows: { key: string; name: string; items: T.FoodItem[] }[] = plan
    .filter((m) => m.items.length)
    .map((m) => ({ key: norm(m.name).replace(/[^a-z]+/g, '-'), name: rename[m.name] ?? m.name, items: m.items }));
  for (const [key, name, text] of [
    ['churrasquinho', 'Churrasquinho habitual', '1 espetinho de carne, 1 espetinho de coxinha da asa, 4 colheres de baião de dois'],
    ['pratinho', 'Pratinho', '1 pratinho misto'],
    ['acai', 'Açaí', '1 açaí com paçoca'],
    ['pos-treino', 'Pós-treino', '1 dose de True Vegan'],
  ]) {
    const items = parse(text);
    if (items.length) rows.push({ key, name, items });
  }
  if (!existing) {
    await db.mealShortcuts.bulkPut(rows.map((r, order) => ({ id: `sc:${r.key}`, ...stamp(), name: r.name, items: r.items, order })));
  }
  await setMeta('shortcutsSeeded', true);
  return existing ? 0 : rows.length;
}
const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
