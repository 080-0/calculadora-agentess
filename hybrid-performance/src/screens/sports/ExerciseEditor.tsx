import { useState } from 'react';
import { Search, Plus, ImagePlus, Trash2, Library } from 'lucide-react';
import { Sheet, Field, Input, Select, NumInput, Button, ListRow, Empty } from '../../components/ui';
import { useApp } from '../../app-context';
import { save, remove } from '../../db/db';
import type { Exercise, LoadType } from '../../db/types';
import { LOAD_TYPE_LABEL } from '../../lib/strength';
import { readImage } from '../../lib/image';
import { norm } from '../../lib/nutrition';
import { toast } from '../../components/toast';
import { ExerciseThumb, LibraryPicker } from '../../components/exercise-visual';
import { exerciseVisual, exerciseFromLibrary, searchLibrary, catLabel, type LibEntry } from '../../lib/exercise-library';

const GROUPS = ['Peito', 'Costas', 'Ombros', 'Ombros (posterior)', 'Bíceps', 'Tríceps', 'Quadríceps', 'Quadríceps / Glúteos', 'Posterior de coxa', 'Glúteos', 'Panturrilhas', 'Abdômen', 'Antebraço', 'Corpo inteiro', 'Funcional', 'HYROX', 'CrossFit', 'Outro'];

export function ExerciseEditor({ exercise, onClose, onSaved }: { exercise: Partial<Exercise> | null; onClose: () => void; onSaved?: (e: Exercise) => void }) {
  const [e, setE] = useState<Partial<Exercise>>(exercise ?? { name: '', muscleGroup: 'Peito', instructions: '', loadType: 'machine', restSec: 90 });
  const set = (p: Partial<Exercise>) => setE((x) => ({ ...x, ...p }));
  const [picking, setPicking] = useState(false);
  const vis = exerciseVisual(e as Exercise, e.name ?? '');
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
        <Field label="Imagem demonstrativa" hint={vis.entry && !vis.custom ? `Biblioteca: ${vis.entry.name}${vis.auto ? ' (automático pelo nome)' : ''}${vis.entry.hasImage ? '' : ' — sem ilustração livre'}` : vis.custom ? 'Foto própria' : 'Nenhuma imagem associada'}>
          <div className="flex items-center gap-3">
            <ExerciseThumb ex={e as Exercise} name={e.name ?? ''} group={e.muscleGroup} size={80} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<Library size={15} />} onClick={() => setPicking(true)}>Biblioteca</Button>
              <label className="inline-flex h-9 items-center gap-2 rounded-xl bg-card2 px-3 text-sm font-semibold cursor-pointer">
                <ImagePlus size={15} />Foto própria<input type="file" accept="image/*" className="hidden" onChange={async (x) => { const f = x.target.files?.[0]; x.target.value = ''; if (f) set({ image: await readImage(f, 600) }); }} />
              </label>
              {(vis.custom || vis.entry) && <Button size="sm" variant="danger" onClick={() => set({ image: null, libraryId: null })}>Remover</Button>}
              {(e.image || e.libraryId !== undefined) && <Button size="sm" onClick={() => set({ image: null, libraryId: undefined })}>Automático</Button>}
            </div>
          </div>
        </Field>
        <Field label="Observações"><Input value={e.notes ?? ''} onChange={(x) => set({ notes: x.target.value })} /></Field>
        {e.id && <Button variant="danger" className="w-full" icon={<Trash2 size={16} />} onClick={async () => {
          if (!confirm('Excluir este exercício da biblioteca? O histórico de treinos já salvos é mantido.')) return;
          await remove('exercises', e.id!); toast('Exercício excluído'); onClose();
        }}>Excluir da biblioteca</Button>}
      </div>
      {picking && <LibraryPicker name={e.name} group={e.muscleGroup} current={vis.entry?.id} onClose={() => setPicking(false)} onPick={(x) => { set({ libraryId: x.id, image: null }); setPicking(false); }} />}
    </Sheet>
  );
}

export function ExercisePicker({ onPick, onClose, title = 'Escolher exercício' }: { onPick: (e: Exercise) => void; onClose: () => void; title?: string }) {
  const { data } = useApp();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState<Partial<Exercise> | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const list = data.exercises.filter((e) => !q || norm(e.name + ' ' + e.muscleGroup).includes(norm(q))).sort((a, b) => a.muscleGroup.localeCompare(b.muscleGroup) || a.name.localeCompare(b.name));
  // exercícios da biblioteca universal que ainda não estão na sua lista
  const mine = new Set(data.exercises.map((e) => exerciseVisual(e).entry?.id).filter(Boolean));
  const fromLib = q.trim().length >= 2 ? searchLibrary(q).filter((x) => !mine.has(x.id)).slice(0, 12) : [];
  const addFromLib = async (x: LibEntry) => {
    const saved = await save<Exercise>('exercises', exerciseFromLibrary(x) as Exercise);
    toast(`${x.name} adicionado à sua biblioteca`);
    onPick(saved); onClose();
  };
  if (creating) return <ExerciseEditor exercise={creating} onClose={() => setCreating(null)} onSaved={(e) => { onPick(e); }} />;
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="relative mb-2">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <Input className="!pl-9" placeholder="Buscar exercício ou grupo" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <Button icon={<Plus size={16} />} onClick={() => setCreating({ name: q, muscleGroup: 'Outro', instructions: '', loadType: 'machine', restSec: 90 })}>Criar novo</Button>
        <Button icon={<Library size={16} />} onClick={() => setBrowsing(true)}>Biblioteca universal</Button>
      </div>
      {list.length === 0 && fromLib.length === 0 && <Empty title="Nenhum exercício encontrado" />}
      <div className="divide-y divide-line/50">
        {list.map((e) => <ListRow key={e.id} icon={<ExerciseThumb ex={e} name={e.name} group={e.muscleGroup} size={44} />} title={e.name} sub={e.muscleGroup} onClick={() => { onPick(e); onClose(); }} />)}
      </div>
      {fromLib.length > 0 && (
        <>
          <div className="text-xs font-semibold text-mute uppercase mt-4 mb-1">Da biblioteca universal</div>
          <div className="divide-y divide-line/50">
            {fromLib.map((x) => <ListRow key={x.id} icon={<ExerciseThumb ex={{ name: x.name, libraryId: x.id }} name={x.name} group={catLabel(x.cat)} size={44} />} title={x.name} sub={`${catLabel(x.cat)} · adicionar`} onClick={() => void addFromLib(x)} />)}
          </div>
        </>
      )}
      {browsing && <LibraryPicker title="Adicionar da biblioteca" withImage={false} onClose={() => setBrowsing(false)} onPick={(x) => {
        const existing = data.exercises.find((e) => exerciseVisual(e).entry?.id === x.id);
        if (existing) { onPick(existing); onClose(); } else void addFromLib(x);
      }} />}
    </Sheet>
  );
}
