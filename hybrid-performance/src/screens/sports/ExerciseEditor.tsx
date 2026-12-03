import { useState } from 'react';
import { Search, Plus, ImagePlus, Trash2 } from 'lucide-react';
import { Sheet, Field, Input, Select, NumInput, Button, ListRow, Empty } from '../../components/ui';
import { useApp } from '../../app-context';
import { save, remove } from '../../db/db';
import type { Exercise, LoadType } from '../../db/types';
import { LOAD_TYPE_LABEL } from '../../lib/strength';
import { readImage } from '../../lib/image';
import { norm } from '../../lib/nutrition';
import { toast } from '../../components/toast';

const GROUPS = ['Peito', 'Costas', 'Ombros', 'Ombros (posterior)', 'Bíceps', 'Tríceps', 'Quadríceps', 'Quadríceps / Glúteos', 'Posterior de coxa', 'Glúteos', 'Panturrilhas', 'Abdômen', 'Antebraço', 'Corpo inteiro', 'Outro'];

export function ExerciseEditor({ exercise, onClose, onSaved }: { exercise: Partial<Exercise> | null; onClose: () => void; onSaved?: (e: Exercise) => void }) {
  const [e, setE] = useState<Partial<Exercise>>(exercise ?? { name: '', muscleGroup: 'Peito', instructions: '', loadType: 'machine', restSec: 90 });
  const set = (p: Partial<Exercise>) => setE((x) => ({ ...x, ...p }));
  const submit = async () => {
    if (!e.name?.trim()) return toast('Informe o nome do exercício', 'err');
    const saved = await save<Exercise>('exercises', { ...(e as Exercise), name: e.name.trim(), restSec: e.restSec ?? 90 });
    toast('Exercício salvo');
    onSaved?.(saved);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={e.id ? 'Editar exercício' : 'Novo exercício'} footer={<Button variant="primary" size="lg" onClick={submit}>Salvar</Button>}>
      <div className="space-y-3">
        <Field label="Nome"><Input value={e.name ?? ''} onChange={(x) => set({ name: x.target.value })} /></Field>
        <Field label="Grupo muscular"><Select value={e.muscleGroup ?? 'Outro'} onChange={(v) => set({ muscleGroup: v })} options={GROUPS.includes(e.muscleGroup ?? '') ? GROUPS : [...GROUPS, e.muscleGroup!]} /></Field>
        <Field label="A carga informada corresponde a"><Select<LoadType> value={e.loadType ?? 'machine'} onChange={(v) => set({ loadType: v })} options={Object.entries(LOAD_TYPE_LABEL).map(([value, label]) => ({ value: value as LoadType, label }))} /></Field>
        <Field label="Descanso padrão (segundos)"><NumInput value={e.restSec} onChange={(v) => set({ restSec: v ?? 90 })} min={0} max={600} decimals={false} /></Field>
        <Field label="Instruções de execução"><textarea className="field min-h-24" value={e.instructions ?? ''} onChange={(x) => set({ instructions: x.target.value })} /></Field>
        <Field label="Imagem demonstrativa" hint="Use uma foto/ilustração própria ou de fonte autorizada.">
          <div className="flex items-center gap-3">
            {e.image ? <img src={e.image} alt="" className="h-20 w-20 rounded-xl object-cover" /> : <div className="h-20 w-20 rounded-xl bg-card2 grid place-items-center text-mute"><ImagePlus /></div>}
            <label className="inline-flex h-10 items-center rounded-xl bg-card2 px-3 text-sm font-semibold cursor-pointer">
              Escolher<input type="file" accept="image/*" className="hidden" onChange={async (x) => { const f = x.target.files?.[0]; if (f) set({ image: await readImage(f, 600) }); }} />
            </label>
            {e.image && <Button size="sm" variant="danger" onClick={() => set({ image: null })}>Remover</Button>}
          </div>
        </Field>
        <Field label="Observações"><Input value={e.notes ?? ''} onChange={(x) => set({ notes: x.target.value })} /></Field>
        {e.id && <Button variant="danger" className="w-full" icon={<Trash2 size={16} />} onClick={async () => {
          if (!confirm('Excluir este exercício da biblioteca? O histórico de treinos já salvos é mantido.')) return;
          await remove('exercises', e.id!); toast('Exercício excluído'); onClose();
        }}>Excluir da biblioteca</Button>}
      </div>
    </Sheet>
  );
}

export function ExercisePicker({ onPick, onClose, title = 'Escolher exercício' }: { onPick: (e: Exercise) => void; onClose: () => void; title?: string }) {
  const { data } = useApp();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = data.exercises.filter((e) => !q || norm(e.name + ' ' + e.muscleGroup).includes(norm(q))).sort((a, b) => a.muscleGroup.localeCompare(b.muscleGroup) || a.name.localeCompare(b.name));
  if (creating) return <ExerciseEditor exercise={{ name: q, muscleGroup: 'Outro', instructions: '', loadType: 'machine', restSec: 90 }} onClose={() => setCreating(false)} onSaved={(e) => { onPick(e); }} />;
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="relative mb-2">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <Input className="!pl-9" placeholder="Buscar exercício ou grupo" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Button className="w-full mb-2" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Criar novo exercício</Button>
      {list.length === 0 && <Empty title="Nenhum exercício encontrado" />}
      <div className="divide-y divide-line/50">
        {list.map((e) => <ListRow key={e.id} title={e.name} sub={e.muscleGroup} onClick={() => { onPick(e); onClose(); }} />)}
      </div>
    </Sheet>
  );
}
