// Miniatura, visualizador ampliado e seletor da biblioteca de ilustrações de exercícios.
import { useEffect, useMemo, useState } from 'react';
import { Dumbbell, ImagePlus, Library, History, Pencil, Search, Sparkles, Camera, Ban, RotateCcw } from 'lucide-react';
import { Sheet, Button, Input, cx } from './ui';
import { useApp } from '../app-context';
import { save } from '../db/db';
import type { Exercise } from '../db/types';
import { exerciseVisual, frameUrls, thumbUrl, searchLibrary, suggestExercises, catLabel, type LibEntry } from '../lib/exercise-library';
import { LIB_CATS, type LibCat } from '../db/catalog/exercise-library';
import { readImage } from '../lib/image';
import { toast } from './toast';

type VisualSource = { name: string; image?: string | null; libraryId?: string | null } | undefined;

/** Miniatura quadrada (72×72 por padrão) usada nas listas de exercícios. */
export function ExerciseThumb({ ex, name, group, size = 72, onClick, className }: {
  ex: VisualSource; name: string; group?: string; size?: number; onClick?: () => void; className?: string;
}) {
  const v = exerciseVisual(ex, name);
  const src = v.custom ?? (v.entry?.hasImage ? thumbUrl(v.entry.id) : undefined);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const style = { width: size, height: size };
  const inner = src && !broken ? (
    <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)}
      className={cx('h-full w-full', v.custom ? 'object-cover' : 'object-contain')} />
  ) : (
    <div className="h-full w-full grid place-items-center text-mute" title={group}>
      <Dumbbell size={size >= 64 ? 24 : 16} />
    </div>
  );
  const cls = cx('shrink-0 overflow-hidden rounded-2xl', src && !broken ? 'bg-white' : 'bg-card2', className);
  if (!onClick) return <div className={cls} style={style} aria-hidden>{inner}</div>;
  return (
    <button type="button" className={cx(cls, 'active:scale-95 transition')} style={style} aria-label={`Ver imagem de ${name}`}
      onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {inner}
    </button>
  );
}

/** Imagem ampliada com as posições do movimento + troca de imagem. */
export function ExerciseViewer({ exerciseId, name, group, onClose, onHistory, onEdit }: {
  exerciseId?: string; name: string; group?: string; onClose: () => void; onHistory?: () => void; onEdit?: () => void;
}) {
  const { data } = useApp();
  const ex = exerciseId ? data.exercises.find((e) => e.id === exerciseId) : undefined;
  const v = exerciseVisual(ex, name);
  const frames = !v.custom && v.entry?.hasImage ? frameUrls(v.entry.id) : [];
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (frames.length < 2 || !playing) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % frames.length), 1100);
    return () => clearInterval(t);
  }, [frames.length, playing]);

  const update = async (patch: Partial<Exercise>, msg: string) => {
    if (!ex) return;
    await save<Exercise>('exercises', { ...ex, ...patch });
    toast(msg);
  };

  return (
    <Sheet open onClose={onClose} title={name}>
      <div className="space-y-3">
        {v.custom ? (
          <img src={v.custom} alt={name} className="w-full max-h-[52dvh] object-contain rounded-2xl bg-card2" />
        ) : frames.length ? (
          <>
            <button type="button" className="block w-full rounded-2xl bg-white overflow-hidden" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pausar animação' : 'Animar movimento'}>
              <img src={frames[frame]} alt={`${name} — posição ${frame + 1}`} className="mx-auto h-[36dvh] max-h-[320px] w-full object-contain" />
            </button>
            <div className="grid grid-cols-2 gap-2">
              {frames.map((f, i) => (
                <button key={f} type="button" onClick={() => { setPlaying(false); setFrame(i); }}
                  className={cx('rounded-xl bg-white overflow-hidden border-2 transition', frame === i ? 'border-accent' : 'border-transparent')}>
                  <img src={f} alt={`Posição ${i + 1}`} loading="lazy" className="h-28 w-full object-contain" />
                  <div className="text-[11px] text-neutral-600 pb-1 font-medium">Posição {i + 1}</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-mute">Toque na imagem para {playing ? 'pausar' : 'animar'} o movimento.</p>
          </>
        ) : (
          <div className="rounded-2xl bg-card2 p-5 text-center text-sm text-mute space-y-1">
            <Dumbbell className="mx-auto" />
            <div className="font-semibold text-fg">{v.entry ? 'Sem ilustração livre para este exercício' : 'Nenhuma imagem associada'}</div>
            <div>Escolha uma imagem da biblioteca ou adicione uma foto sua.</div>
          </div>
        )}

        <div className="text-sm">
          <div className="text-mute">{group}{v.entry && !v.custom ? ` · Biblioteca: ${v.entry.name}` : ''}</div>
          {v.auto && v.entry?.hasImage && <div className="text-xs text-mute mt-0.5 flex items-center gap-1"><Sparkles size={12} />Imagem associada automaticamente pelo nome.</div>}
          {ex?.instructions && <p className="mt-2">{ex.instructions}</p>}
        </div>

        {ex && (
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" icon={<Library size={15} />} onClick={() => setPicking(true)}>Trocar imagem</Button>
            <label className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-card2 px-3 text-sm font-semibold cursor-pointer active:scale-[0.97]">
              <Camera size={15} />Foto própria
              <input type="file" accept="image/*" className="hidden" onChange={async (x) => {
                const f = x.target.files?.[0]; x.target.value = '';
                if (f) await update({ image: await readImage(f, 600) }, 'Foto do exercício salva');
              }} />
            </label>
            {(v.custom || v.entry) && <Button size="sm" icon={<Ban size={15} />} onClick={() => update({ image: null, libraryId: null }, 'Imagem removida')}>Sem imagem</Button>}
            {(ex.image || ex.libraryId !== undefined) && <Button size="sm" icon={<RotateCcw size={15} />} onClick={() => update({ image: null, libraryId: undefined }, 'Associação automática restaurada')}>Automático</Button>}
          </div>
        )}
        {(onHistory || onEdit) && (
          <div className="grid grid-cols-2 gap-2">
            {onHistory && <Button size="sm" icon={<History size={15} />} onClick={() => { onClose(); onHistory(); }}>Histórico</Button>}
            {onEdit && <Button size="sm" icon={<Pencil size={15} />} onClick={() => { onClose(); onEdit(); }}>Editar exercício</Button>}
          </div>
        )}
        {!v.custom && frames.length > 0 && (
          <p className="text-[10px] text-mute">Ilustração: Everkinetic · <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/deed.pt_BR" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></p>
        )}
      </div>
      {picking && ex && (
        <LibraryPicker name={ex.name} group={ex.muscleGroup} current={v.entry?.id} onClose={() => setPicking(false)}
          onPick={(e) => { void update({ libraryId: e.id, image: null }, `Imagem: ${e.name}`); setPicking(false); }} />
      )}
    </Sheet>
  );
}

/** Grade com a biblioteca universal de ilustrações (busca + categorias + sugestões). */
export function LibraryPicker({ name, group, current, onPick, onClose, title = 'Biblioteca de exercícios', withImage = true }: {
  name?: string; group?: string; current?: string; onPick: (e: LibEntry) => void; onClose: () => void; title?: string; withImage?: boolean;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<LibCat | null>(null);
  const suggestions = useMemo(() => (name ? suggestExercises(name, { group, withImage, limit: 6 }) : []), [name, group, withImage]);
  const list = useMemo(() => searchLibrary(q, cat, withImage), [q, cat, withImage]);
  const showSug = !q && !cat && suggestions.length > 0;
  return (
    <Sheet open onClose={onClose} title={title} full>
      <div className="relative mb-2">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <Input className="!pl-9" placeholder="Buscar (ex.: puxada, hip thrust, rosca)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 -mx-1 px-1">
        <CatChip active={!cat} onClick={() => setCat(null)}>Todos</CatChip>
        {LIB_CATS.map((c) => <CatChip key={c.id} active={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}>{c.label}</CatChip>)}
      </div>
      {showSug && (
        <>
          <div className="text-xs font-semibold text-mute uppercase mt-1 mb-2">Parecidos com “{name}”</div>
          <Grid items={suggestions} current={current} onPick={onPick} />
          <div className="text-xs font-semibold text-mute uppercase mt-4 mb-2">Todos</div>
        </>
      )}
      {list.length === 0 ? <p className="text-center text-sm text-mute py-6">Nada encontrado. Você pode usar uma foto própria.</p> : <Grid items={list} current={current} onPick={onPick} />}
      <p className="text-[10px] text-mute mt-4">Ilustrações: Everkinetic, licença CC BY-SA 4.0. Exercícios sem ilustração livre (ex.: HYROX, CrossFit) aparecem com marcador; use uma foto própria.</p>
    </Sheet>
  );
}

function CatChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cx('h-8 shrink-0 rounded-full px-3 text-xs font-semibold transition', active ? 'bg-accent text-accentfg' : 'bg-card2 text-mute')}>{children}</button>;
}

function Grid({ items, current, onPick }: { items: LibEntry[]; current?: string; onPick: (e: LibEntry) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((e) => (
        <button key={e.id} type="button" onClick={() => onPick(e)} className={cx('text-left rounded-2xl p-1.5 transition active:scale-95', current === e.id ? 'bg-accent/20 ring-2 ring-accent' : 'bg-card')}>
          <div className={cx('aspect-square w-full overflow-hidden rounded-xl', e.hasImage ? 'bg-white' : 'bg-card2 grid place-items-center text-mute')}>
            {e.hasImage ? <img src={thumbUrl(e.id)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" /> : <ImagePlus size={20} />}
          </div>
          <div className="mt-1 text-[11px] leading-tight font-medium line-clamp-2">{e.name}</div>
          <div className="text-[10px] text-mute">{catLabel(e.cat)}</div>
        </button>
      ))}
    </div>
  );
}
