import { useState } from 'react';
import { Plus, Pencil, Info } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, SectionTitle, Sheet, Field, Input, NumInput } from '../../components/ui';
import { ItemRow, FoodAdder } from './MealEditor';
import { save, remove } from '../../db/db';
import type { DietMeal, Profile } from '../../db/types';
import { sumItems } from '../../lib/nutrition';
import { WEEKDAYS, fmtNum } from '../../lib/date';
import { toast } from '../../components/toast';

export default function DietPlan() {
  const { data: d } = useApp();
  const [edit, setEdit] = useState<Partial<DietMeal> | null>(null);
  const [p, setP] = useState<Profile>(d.profile);
  const tot = sumItems(d.dietMeals.flatMap((m) => m.items));
  return (
    <div className="space-y-3">
      <Card className="text-xs text-mute flex gap-2"><Info size={14} className="shrink-0" />Plano base adaptado à rotina CLT. Alterar o plano não modifica refeições já registradas.</Card>
      <SectionTitle action={<span className="text-xs text-mute tabular">{fmtNum(tot.kcal)} kcal · P {fmtNum(tot.p)} g</span>}>Refeições do plano</SectionTitle>
      {d.dietMeals.map((m) => {
        const t = sumItems(m.items);
        return (
          <Card key={m.id} className="!p-3" onClick={() => setEdit(m)}>
            <div className="flex items-center gap-2"><span className="text-sm font-bold text-mute tabular w-12">{m.time}</span><span className="flex-1 font-semibold">{m.name}</span><span className="text-xs tabular text-mute">{fmtNum(t.kcal)} kcal</span><Pencil size={14} className="text-mute" /></div>
            <div className="text-xs text-mute mt-1">{m.items.map((i) => `${i.name} ${i.grams} g`).join(' · ')}</div>
            {m.notes && <div className="text-[11px] text-mute mt-1 italic">{m.notes}</div>}
          </Card>
        );
      })}
      <Button className="w-full" icon={<Plus size={16} />} onClick={() => setEdit({ name: '', time: '12:00', items: [], order: d.dietMeals.length })}>Adicionar refeição ao plano</Button>

      <SectionTitle>Metas (estimativas iniciais)</SectionTitle>
      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
            <Field key={wd} label={`${WEEKDAYS[wd]} (kcal)`}><NumInput value={p.kcalByWeekday[wd]} decimals={false} min={1000} max={6000} onChange={(v) => v && setP({ ...p, kcalByWeekday: p.kcalByWeekday.map((x, i) => (i === wd ? v : x)) })} /></Field>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Proteína (g)"><NumInput value={p.proteinTarget} decimals={false} min={30} max={400} onChange={(v) => v && setP({ ...p, proteinTarget: v })} /></Field>
          <Field label="Carbo (g)"><NumInput value={p.carbTarget} decimals={false} min={0} max={900} onChange={(v) => v != null && setP({ ...p, carbTarget: v })} /></Field>
          <Field label="Gordura (g)"><NumInput value={p.fatTarget} decimals={false} min={0} max={300} onChange={(v) => v != null && setP({ ...p, fatTarget: v })} /></Field>
        </div>
        <Field label="Meta de água (ml/dia)"><NumInput value={p.waterTargetMl} decimals={false} min={500} max={8000} onChange={(v) => v && setP({ ...p, waterTargetMl: v })} /></Field>
        <Button variant="primary" className="w-full" onClick={async () => { await save<Profile>('profile', { ...d.profile, kcalByWeekday: p.kcalByWeekday, proteinTarget: p.proteinTarget, carbTarget: p.carbTarget, fatTarget: p.fatTarget, waterTargetMl: p.waterTargetMl }); toast('Metas atualizadas'); }}>Salvar metas</Button>
      </Card>
      {edit && <PlanMealEditor meal={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PlanMealEditor({ meal, onClose }: { meal: Partial<DietMeal>; onClose: () => void }) {
  const [m, setM] = useState(meal);
  const items = m.items ?? [];
  const t = sumItems(items);
  return (
    <Sheet open onClose={onClose} title={m.id ? 'Editar refeição do plano' : 'Nova refeição do plano'} footer={
      <div className="flex gap-2">{m.id && <Button variant="danger" onClick={async () => { if (confirm('Remover esta refeição do plano?')) { await remove('dietMeals', m.id!); onClose(); } }}>Excluir</Button>}
        <Button variant="primary" size="lg" className="flex-1" onClick={async () => { if (!m.name?.trim()) return toast('Informe o nome', 'err'); await save<DietMeal>('dietMeals', m as DietMeal); toast('Plano atualizado'); onClose(); }}>Salvar · {fmtNum(t.kcal)} kcal</Button></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <Field label="Nome"><Input value={m.name ?? ''} onChange={(e) => setM({ ...m, name: e.target.value })} /></Field>
          <Field label="Horário"><Input type="time" value={m.time ?? ''} onChange={(e) => setM({ ...m, time: e.target.value })} /></Field>
        </div>
        <Field label="Ordem"><NumInput value={m.order} decimals={false} min={0} max={50} onChange={(v) => setM({ ...m, order: v ?? 0 })} /></Field>
        <div className="space-y-2">{items.map((it, i) => <ItemRow key={i} it={it} onChange={(n) => setM({ ...m, items: items.map((x, j) => (j === i ? n : x)) })} onRemove={() => setM({ ...m, items: items.filter((_, j) => j !== i) })} />)}</div>
        <FoodAdder onAdd={(its) => setM({ ...m, items: [...items, ...its] })} />
        <Field label="Observações / substituições"><textarea className="field min-h-16" value={m.notes ?? ''} onChange={(e) => setM({ ...m, notes: e.target.value })} /></Field>
      </div>
    </Sheet>
  );
}
