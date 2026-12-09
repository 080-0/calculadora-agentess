import { useState } from 'react';
import { Play, Plus, Pencil, ArrowUp, ArrowDown, X, History, Dumbbell, Trash2, Archive, CheckCircle2, Circle } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, IconButton, SectionTitle, Sheet, Field, Input, NumInput, Toggle, Empty, cx, Badge } from '../../components/ui';
import { save, remove } from '../../db/db';
import type { Template, TemplateItem, Profile } from '../../db/types';
import { exerciseHistory, exerciseRecords, workoutStats } from '../../lib/strength';
import { adaptationActive } from '../../lib/workout-builder';
import { fmtDate, fmtDuration, fmtNum, today, addDays } from '../../lib/date';
import { ExercisePicker, ExerciseEditor } from './ExerciseEditor';
import ExerciseHistory from './ExerciseHistory';
import { ExerciseThumb, ExerciseViewer } from '../../components/exercise-visual';
import { toast } from '../../components/toast';

export default function Strength() {
  const app = useApp();
  const d = app.data;
  const active = d.templates.filter((t) => !t.archived);
  const [sel, setSel] = useState<string>(() => sessionStorage.getItem('tpl') ?? active[0]?.id ?? '');
  const tpl = active.find((t) => t.id === sel) ?? active[0];
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [hist, setHist] = useState<{ id: string; name: string } | null>(null);
  const [editEx, setEditEx] = useState<string | null>(null);
  const [view, setView] = useState<{ id: string; name: string; group: string } | null>(null);
  const adapt = adaptationActive(d.profile, today());
  const recent = d.workouts.filter((w) => w.status === 'done').sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);

  // treino de hoje com este modelo (em andamento tem prioridade) → check de conclusão
  const todayW = tpl ? d.workouts.filter((w) => w.templateId === tpl.id && w.date === today()).sort((a, b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress') || b.startedAt - a.startedAt)[0] : undefined;

  const choose = (id: string) => { setSel(id); sessionStorage.setItem('tpl', id); };

  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
        {active.map((t) => (
          <button key={t.id} onClick={() => choose(t.id)} className={cx('h-14 min-w-14 px-4 rounded-2xl text-xl font-bold transition active:scale-95', tpl?.id === t.id ? 'bg-accent text-accentfg' : 'bg-card text-mute')}>{t.code}</button>
        ))}
        <button onClick={() => setEditing('new')} className="h-14 min-w-14 rounded-2xl bg-card text-mute grid place-items-center" aria-label="Criar treino"><Plus /></button>
      </div>

      {!tpl ? <Empty icon={<Dumbbell size={20} />} title="Nenhum treino cadastrado" action={<Button variant="primary" onClick={() => setEditing('new')}>Criar treino</Button>} /> : (
        <>
          <Card>
            <div className="flex items-start gap-3">
              <div className="flex-1">
                <div className="text-xs text-mute font-semibold uppercase">Treino {tpl.code}</div>
                <div className="text-xl font-bold">{tpl.name}</div>
                <div className="text-sm text-mute">{tpl.items.length} exercícios · {tpl.items.reduce((s, i) => s + (adapt ? Math.min(2, i.sets) : i.sets), 0)} séries</div>
              </div>
              <IconButton label="Editar treino" onClick={() => setEditing(tpl)}><Pencil size={16} /></IconButton>
            </div>
            {adapt && <div className="mt-2"><Badge>Adaptação ativa: 2 séries de trabalho por exercício</Badge></div>}
            <Button variant="primary" size="lg" className="mt-3" icon={<Play size={18} fill="currentColor" />} onClick={() => app.startWorkout(tpl.id)}>Iniciar treino {tpl.code}</Button>
          </Card>

          {todayW && <div className="px-1 text-sm text-mute tabular">{todayW.exercises.filter((e) => e.done).length} de {todayW.exercises.length} exercícios concluídos{todayW.status === 'in_progress' ? ' · treino em andamento' : ' hoje'}</div>}
          <div className="space-y-2">
            {tpl.items.map((it, i) => {
              const ex = d.exercises.find((e) => e.id === it.exerciseId);
              if (!ex) return <Card key={i} className="text-sm text-mute">Exercício removido da biblioteca</Card>;
              const h = exerciseHistory(d.workouts, ex.id);
              const rec = exerciseRecords(h);
              const last = h[0];
              const sets = adapt ? Math.min(2, it.sets) : it.sets;
              const done = !!todayW?.exercises.find((e) => e.exerciseId === ex.id)?.done;
              return (
                <Card key={it.exerciseId + i} className="!p-3" onClick={() => setView({ id: ex.id, name: ex.name, group: ex.muscleGroup })}>
                  <div className="flex items-center gap-3">
                    <ExerciseThumb ex={ex} name={ex.name} group={ex.muscleGroup} onClick={() => setView({ id: ex.id, name: ex.name, group: ex.muscleGroup })} />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold leading-snug line-clamp-2">{ex.name}</div>
                      <div className="text-xs text-mute truncate tabular">{ex.muscleGroup} · {sets} × {it.repMin === it.repMax ? it.repMin : `${it.repMin}–${it.repMax}`} · {it.restSec ?? ex.restSec}s</div>
                      <div className="text-sm tabular mt-0.5 truncate">
                        {last?.stats.topLoad != null ? <span className="font-semibold text-accent">Última carga: {fmtNum(last.stats.topLoad, 1)} kg{last.stats.repsAtTop != null ? ` × ${last.stats.repsAtTop}` : ''}</span> : <span className="text-mute">Sem registros</span>}
                        {rec.maxLoad != null && rec.maxLoad !== last?.stats.topLoad && <span className="text-xs text-mute"> · Máx {rec.maxLoad} kg</span>}
                      </div>
                    </div>
                    {done ? <CheckCircle2 size={26} className="shrink-0 text-accent" aria-label="Concluído" /> : <Circle size={26} className="shrink-0 text-line" aria-label="Pendente" />}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Card>
        <div className="flex items-center gap-3">
          <div className="flex-1"><div className="font-semibold">Adaptação inicial</div><div className="text-xs text-mute">2 séries de trabalho por exercício durante {d.profile.adaptationWeeks} semanas.</div></div>
          <Toggle checked={adapt} label="Adaptação inicial" onChange={async (v) => {
            await save<Profile>('profile', { ...d.profile, adaptationStart: v ? today() : null });
            toast(v ? `Adaptação ativa até ${fmtDate(addDays(today(), d.profile.adaptationWeeks * 7 - 1))}` : 'Adaptação desativada');
          }} />
        </div>
      </Card>

      <Button className="w-full" icon={<Dumbbell size={16} />} onClick={() => app.startWorkout(null)}>Treino livre (sem modelo)</Button>

      <SectionTitle>Histórico</SectionTitle>
      {recent.length === 0 ? <Empty icon={<History size={20} />} title="Nenhum treino salvo" text="Seus treinos finalizados ficam permanentemente aqui." /> : (
        <div className="space-y-2">
          {recent.slice(0, 30).map((w) => {
            const s = workoutStats(w);
            return (
              <Card key={w.id} className="!p-3" onClick={() => app.openWorkout(w.id)}>
                <div className="flex justify-between"><span className="font-semibold text-sm truncate">{w.templateName}</span><span className="text-xs text-mute">{fmtDate(w.date, { day: '2-digit', month: 'short', year: '2-digit' })}</span></div>
                <div className="text-xs text-mute tabular">{fmtDuration(w.durationSec, false)} · {s.sets} séries · {fmtNum(s.volume)} kg{s.partial ? ' (parcial)' : ''}</div>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <TemplateEditor tpl={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(id) => choose(id)} />}
      {hist && <ExerciseHistory exerciseId={hist.id} name={hist.name} onClose={() => setHist(null)} />}
      {view && <ExerciseViewer exerciseId={view.id} name={view.name} group={view.group} onClose={() => setView(null)} onHistory={() => setHist({ id: view.id, name: view.name })} onEdit={() => setEditEx(view.id)} />}
      {editEx && <ExerciseEditor exercise={d.exercises.find((e) => e.id === editEx) ?? null} onClose={() => setEditEx(null)} />}
    </div>
  );
}

function TemplateEditor({ tpl, onClose, onSaved }: { tpl: Template | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { data } = useApp();
  const nextCode = String.fromCharCode(65 + data.templates.length);
  const [t, setT] = useState<Partial<Template>>(tpl ?? { code: nextCode, name: '', items: [], order: data.templates.length });
  const [picking, setPicking] = useState(false);
  const items = t.items ?? [];
  const setItem = (i: number, p: Partial<TemplateItem>) => setT((x) => ({ ...x, items: items.map((it, j) => (j === i ? { ...it, ...p } : it)) }));
  const move = (i: number, dir: number) => { const j = i + dir; if (j < 0 || j >= items.length) return; const a = [...items]; [a[i], a[j]] = [a[j], a[i]]; setT((x) => ({ ...x, items: a })); };
  const submit = async () => {
    if (!t.code?.trim() || !t.name?.trim()) return toast('Informe código e nome do treino', 'err');
    if (data.templates.some((x) => x.code.toUpperCase() === t.code!.trim().toUpperCase() && x.id !== t.id && !x.archived)) return toast('Já existe um treino com esse código', 'err');
    const s = await save<Template>('templates', { ...(t as Template), code: t.code.trim().toUpperCase(), name: t.name.trim() });
    toast('Treino salvo. Treinos anteriores no histórico não são alterados.');
    onSaved(s.id); onClose();
  };
  return (
    <Sheet open onClose={onClose} title={tpl ? `Editar treino ${tpl.code}` : 'Novo treino'} footer={<Button variant="primary" size="lg" onClick={submit}>Salvar treino</Button>}>
      <div className="grid grid-cols-[80px_1fr] gap-2 mb-3">
        <Field label="Código"><Input value={t.code ?? ''} maxLength={3} onChange={(e) => setT({ ...t, code: e.target.value })} /></Field>
        <Field label="Nome"><Input value={t.name ?? ''} placeholder="Ex.: Pernas e glúteos" onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
      </div>
      <div className="space-y-2">
        {items.map((it, i) => {
          const ex = data.exercises.find((e) => e.id === it.exerciseId);
          return (
            <div key={it.exerciseId + i} className="rounded-2xl bg-card p-3">
              <div className="flex items-center gap-2">
                <ExerciseThumb ex={ex} name={ex?.name ?? ''} group={ex?.muscleGroup} size={40} className="!rounded-xl" />
                <div className="flex-1 font-medium text-sm truncate">{i + 1}. {ex?.name ?? 'Exercício removido'}</div>
                <IconButton label="Subir" onClick={() => move(i, -1)}><ArrowUp size={14} /></IconButton>
                <IconButton label="Descer" onClick={() => move(i, 1)}><ArrowDown size={14} /></IconButton>
                <IconButton label="Remover" onClick={() => setT((x) => ({ ...x, items: items.filter((_, j) => j !== i) }))}><X size={14} /></IconButton>
              </div>
              <div className="grid grid-cols-4 gap-2 mt-2">
                <Field label="Séries"><NumInput value={it.sets} decimals={false} min={1} max={20} onChange={(v) => v && setItem(i, { sets: v })} /></Field>
                <Field label="Reps mín."><NumInput value={it.repMin} decimals={false} min={1} max={100} onChange={(v) => v && setItem(i, { repMin: v })} /></Field>
                <Field label="Reps máx."><NumInput value={it.repMax} decimals={false} min={1} max={100} onChange={(v) => v && setItem(i, { repMax: v })} /></Field>
                <Field label="Desc. (s)"><NumInput value={it.restSec ?? ex?.restSec ?? 90} decimals={false} min={0} max={600} onChange={(v) => setItem(i, { restSec: v ?? undefined })} /></Field>
              </div>
            </div>
          );
        })}
      </div>
      <Button className="w-full mt-3" icon={<Plus size={16} />} onClick={() => setPicking(true)}>Adicionar exercício</Button>
      {tpl && (
        <div className="flex gap-2 mt-3">
          <Button className="flex-1" icon={<Archive size={16} />} onClick={async () => { await save<Template>('templates', { ...tpl, archived: true }); toast('Treino arquivado'); onClose(); }}>Arquivar</Button>
          <Button className="flex-1" variant="danger" icon={<Trash2 size={16} />} onClick={async () => {
            if (!confirm('Excluir este modelo de treino? O histórico de treinos realizados é mantido.')) return;
            await remove('templates', tpl.id); toast('Modelo excluído'); onClose();
          }}>Excluir</Button>
        </div>
      )}
      {picking && <ExercisePicker onPick={(e) => setT((x) => ({ ...x, items: [...(x.items ?? []), { exerciseId: e.id, sets: 3, repMin: 8, repMax: 12 }] }))} onClose={() => setPicking(false)} />}
    </Sheet>
  );
}
