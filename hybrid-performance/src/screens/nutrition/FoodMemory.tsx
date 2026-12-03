import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Brain, Zap, Trash2, Plus } from 'lucide-react';
import { Sheet, Field, Input, NumInput, Button, Segmented, Empty, cx } from '../../components/ui';
import { db, save, remove } from '../../db/db';
import type { Food, FoodItem, MealShortcut } from '../../db/types';
import { norm, sumItems } from '../../lib/nutrition';
import { fmtNum } from '../../lib/date';
import { toast } from '../../components/toast';
import { ItemRow, FoodAdder } from './MealEditor';

/** Rascunho de referência pessoal, em valores POR PORÇÃO (é assim que o usuário pensa). */
export interface PersonalDraft {
  id?: string;
  name: string; aliases: string; grams: number | null;
  kcal: number | null; p: number | null; c: number | null; f: number | null;
  ingredients: string; prep: string; source?: string; corrections?: string[];
  spoon?: Food['spoon']; head?: string; includes?: string[];
}

export function draftFromFood(f: Food): PersonalDraft {
  const g = f.unitGrams ?? 100, k = g / 100;
  return {
    id: f.id, name: f.name, aliases: (f.aliases ?? []).filter((a) => a !== norm(f.name)).join(', '), grams: g,
    kcal: Math.round(f.kcal * k), p: +(f.p * k).toFixed(1), c: +(f.c * k).toFixed(1), f: +(f.f * k).toFixed(1),
    ingredients: f.ingredients ?? '', prep: f.prep ?? '', source: f.source, corrections: f.corrections, spoon: f.spoon, head: f.head, includes: f.includes,
  };
}

/** Grava a referência pessoal (valores guardados por 100 g, como o resto da base). */
export async function savePersonal(d: PersonalDraft) {
  if (!d.name.trim() || !d.grams || d.kcal == null) { toast('Informe nome, porção (g) e kcal', 'err'); return null; }
  const k = 100 / d.grams;
  const aliases = [...new Set([d.name, ...d.aliases.split(/[,;\n]/)].map((a) => norm(a)).filter(Boolean))];
  const cur = d.id ? await db.foods.get(d.id) : undefined;
  return save<Food>('foods', {
    ...(cur ?? {}), id: d.id, name: d.name.trim(), aliases,
    kcal: Math.round(d.kcal * k), p: +((d.p ?? 0) * k).toFixed(1), c: +((d.c ?? 0) * k).toFixed(1), f: +((d.f ?? 0) * k).toFixed(1),
    unitName: cur?.unitName && cur.unitName !== 'porção' ? cur.unitName : 'porção habitual', unitGrams: Math.round(d.grams),
    ingredients: d.ingredients.trim() || undefined, prep: d.prep.trim() || undefined,
    spoon: d.spoon, head: d.head, includes: d.includes,
    personal: true, custom: true, tags: ['pessoal'], source: d.source ?? 'pessoal', corrections: d.corrections ?? [],
  });
}

export function PersonalForm({ draft, onDone }: { draft: PersonalDraft; onDone: () => void }) {
  const [d, setD] = useState(draft);
  const set = (p: Partial<PersonalDraft>) => setD({ ...d, ...p });
  return (
    <div className="space-y-2">
      <Field label="Nome" hint="Ex.: Meu espetinho de carne, Minha dose de True Vegan"><Input value={d.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Também entender quando eu disser" hint="Separe por vírgula. Esses nomes passam a valer mais que a base."><Input value={d.aliases} onChange={(e) => set({ aliases: e.target.value })} placeholder="meu espetinho, espetinho de carne" /></Field>
      <div className="text-xs text-mute">Valores de 1 porção habitual:</div>
      <div className="grid grid-cols-5 gap-1.5">
        <Field label="Porção g"><NumInput value={d.grams} min={1} max={3000} className="!px-2" decimals={false} onChange={(v) => set({ grams: v })} /></Field>
        <Field label="kcal"><NumInput value={d.kcal} min={0} max={10000} className="!px-2" onChange={(v) => set({ kcal: v })} /></Field>
        <Field label="Prot."><NumInput value={d.p} min={0} max={500} className="!px-2" onChange={(v) => set({ p: v })} /></Field>
        <Field label="Carb."><NumInput value={d.c} min={0} max={1000} className="!px-2" onChange={(v) => set({ c: v })} /></Field>
        <Field label="Gord."><NumInput value={d.f} min={0} max={500} className="!px-2" onChange={(v) => set({ f: v })} /></Field>
      </div>
      <Field label="Ingredientes (opcional)"><Input value={d.ingredients} onChange={(e) => set({ ingredients: e.target.value })} /></Field>
      <Field label="Preparo (opcional)"><Input value={d.prep} onChange={(e) => set({ prep: e.target.value })} placeholder="na brasa, sem óleo…" /></Field>
      {d.source && <div className="text-[11px] text-mute">Fonte: {d.source}</div>}
      {!!d.corrections?.length && <div className="text-[11px] text-mute">Correções: {d.corrections.join(' · ')}</div>}
      <div className="flex gap-2">
        {d.id && <Button variant="danger" onClick={async () => { if (confirm('Excluir esta referência?')) { await remove('foods', d.id!); toast('Referência excluída'); onDone(); } }}><Trash2 size={14} /></Button>}
        <Button variant="secondary" className="flex-1" onClick={onDone}>Cancelar</Button>
        <Button variant="primary" className="flex-1" onClick={async () => { if (await savePersonal(d)) { toast('Salvo na sua memória'); onDone(); } }}>Salvar</Button>
      </div>
    </div>
  );
}

export function ShortcutForm({ sc, onDone }: { sc: Partial<MealShortcut>; onDone: () => void }) {
  const [name, setName] = useState(sc.name ?? '');
  const [items, setItems] = useState<FoodItem[]>(sc.items ?? []);
  const [adding, setAdding] = useState(false);
  const tot = sumItems(items);
  return (
    <div className="space-y-2">
      <Field label="Nome do atalho"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Churrasquinho habitual" /></Field>
      <div className="text-sm tabular">{fmtNum(tot.kcal)} kcal · P {fmtNum(tot.p)} g · C {fmtNum(tot.c)} g · G {fmtNum(tot.f)} g</div>
      {items.map((it, i) => <ItemRow key={i} it={it} onChange={(n) => setItems(items.map((x, j) => (j === i ? n : x)))} onRemove={() => setItems(items.filter((_, j) => j !== i))} />)}
      {adding ? <FoodAdder onAdd={(its) => { setItems([...items, ...its]); setAdding(false); }} /> : <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Adicionar alimento</Button>}
      <div className="flex gap-2">
        {sc.id && <Button variant="danger" onClick={async () => { if (confirm('Excluir este atalho?')) { await remove('mealShortcuts', sc.id!); toast('Atalho excluído'); onDone(); } }}><Trash2 size={14} /></Button>}
        <Button className="flex-1" onClick={onDone}>Cancelar</Button>
        <Button variant="primary" className="flex-1" onClick={async () => {
          if (!name.trim() || !items.length) return toast('Informe o nome e pelo menos um alimento', 'err');
          const order = sc.order ?? (await db.mealShortcuts.count());
          await save<MealShortcut>('mealShortcuts', { ...sc, name: name.trim(), items, order } as MealShortcut);
          toast('Atalho salvo'); onDone();
        }}>Salvar</Button>
      </div>
    </div>
  );
}

/** "Minha memória": referências pessoais e atalhos — ver, editar e excluir. */
export function MemorySheet({ onClose, initial }: { onClose: () => void; initial?: { personal?: PersonalDraft; shortcut?: Partial<MealShortcut> } }) {
  const [tab, setTab] = useState<'personal' | 'shortcuts'>(initial?.shortcut ? 'shortcuts' : 'personal');
  const [editP, setEditP] = useState<PersonalDraft | null>(initial?.personal ?? null);
  const [editS, setEditS] = useState<Partial<MealShortcut> | null>(initial?.shortcut ?? null);
  const personal = useLiveQuery(async () => (await db.foods.toArray()).filter((f) => f.personal).sort((a, b) => a.name.localeCompare(b.name)), []);
  const shortcuts = useLiveQuery(() => db.mealShortcuts.orderBy('order').toArray(), []);
  const editing = editP || editS;
  return (
    <Sheet open onClose={onClose} title="Minha memória alimentar">
      {!editing && <Segmented value={tab} onChange={setTab} className="mb-3" options={[{ value: 'personal', label: <span className="flex items-center gap-1"><Brain size={14} />Referências</span> }, { value: 'shortcuts', label: <span className="flex items-center gap-1"><Zap size={14} />Atalhos</span> }]} />}
      {editP && <PersonalForm draft={editP} onDone={() => setEditP(null)} />}
      {editS && <ShortcutForm sc={editS} onDone={() => setEditS(null)} />}
      {!editing && tab === 'personal' && (
        <div className="space-y-2">
          <p className="text-xs text-mute">Suas porções e preparos. Quando você usa esses nomes no chat, eles têm prioridade sobre a base. No chat, toque num alimento e em “Lembrar como meu” para criar uma.</p>
          {!personal?.length && <Empty icon={<Brain size={20} />} title="Nenhuma referência ainda" text="Ex.: “Meu espetinho de carne”, “Minha dose de True Vegan”, “Meu almoço no trabalho”." />}
          {personal?.map((f) => (
            <button key={f.id} className="w-full text-left rounded-xl bg-card2 p-2.5" onClick={() => setEditP(draftFromFood(f))}>
              <div className="text-sm font-medium">{f.name}</div>
              <div className="text-xs text-mute tabular">{f.unitGrams} g · {fmtNum(Math.round(f.kcal * (f.unitGrams ?? 100) / 100))} kcal por {f.unitName ?? 'porção'}{f.aliases?.length ? ` · “${f.aliases.slice(0, 3).join('”, “')}”` : ''}</div>
            </button>
          ))}
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditP({ name: '', aliases: '', grams: 100, kcal: null, p: null, c: null, f: null, ingredients: '', prep: '' })}>Nova referência</Button>
        </div>
      )}
      {!editing && tab === 'shortcuts' && (
        <div className="space-y-2">
          <p className="text-xs text-mute">Refeições frequentes. No chat, toque no atalho para preencher os itens (dá para ajustar as quantidades antes de registrar).</p>
          {shortcuts?.map((s) => {
            const t = sumItems(s.items);
            return (
              <button key={s.id} className={cx('w-full text-left rounded-xl bg-card2 p-2.5')} onClick={() => setEditS(s)}>
                <div className="text-sm font-medium">{s.name} <span className="text-mute tabular">· {fmtNum(t.kcal)} kcal</span></div>
                <div className="text-xs text-mute truncate">{s.items.map((i) => `${i.name} ${i.grams} g`).join(', ')}</div>
              </button>
            );
          })}
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditS({ name: '', items: [] })}>Novo atalho</Button>
        </div>
      )}
    </Sheet>
  );
}
