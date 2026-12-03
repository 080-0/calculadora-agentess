import { useEffect, useMemo, useState } from 'react';
import { Upload, Plus, X, Trash2, FileCheck2, Loader2 } from 'lucide-react';
import { useApp } from '../../app-context';
import { Sheet, Field, Input, NumInput, Button, Chips, Select, Toggle, Card, IconButton, Badge, Segmented } from '../../components/ui';
import { save, remove, db } from '../../db/db';
import type { Activity, SportKind, HyroxStation, CrossfitMovement, CustomSport } from '../../db/types';
import { SPORT_META, RUN_TYPES, CARDIO_TYPES, HYROX_STATIONS, CROSSFIT_FORMATS, paceOf, speedOf } from '../../lib/sports';
import { today, nowTime, parseDuration, fmtDuration, fmtPace, fmtNum } from '../../lib/date';
import { parseGPX, parseTCX, parseFIT, parseCSV, parseActivityText, type ImportedActivity } from '../../lib/importers';
import { ocrImage } from '../../lib/ocr';
import { toast } from '../../components/toast';

type Props = { sport: SportKind; date?: string; id?: string; subtype?: string; onClose: () => void };

const blank = (sport: SportKind, date: string, subtype?: string): Partial<Activity> => ({
  sport, date, time: nowTime(),
  subtype: subtype ?? (sport === 'run' ? 'Rodagem leve' : sport === 'cardio' ? 'Bike ergométrica' : sport === 'crossfit' ? 'WOD' : sport === 'hyrox' ? 'Simulado' : 'Outro'),
  durationSec: null, distanceKm: null, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, rpe: null,
  powerW: null, resistance: null, shoeId: null, location: '', notes: '', source: 'manual',
  stations: sport === 'hyrox' ? HYROX_STATIONS.filter((s) => s !== 'Corrida').map((name) => ({ name, timeSec: null, load: null, reps: null, distanceM: null })) : undefined,
  movements: sport === 'crossfit' ? [] : undefined, category: sport === 'crossfit' ? 'RX' : undefined, rounds: null, transitionsSec: null, fullSimulation: sport === 'hyrox' ? true : undefined,
});

function DurationInput({ value, onChange, placeholder = 'mm:ss ou h:mm:ss' }: { value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string }) {
  const [txt, setTxt] = useState(value ? fmtDuration(value) : '');
  useEffect(() => { if ((parseDuration(txt) ?? null) !== (value ?? null)) setTxt(value ? fmtDuration(value) : ''); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = txt.trim() !== '' && parseDuration(txt) == null;
  return <input inputMode="numeric" className={`field tabular ${bad ? '!border-bad' : ''}`} placeholder={placeholder} value={txt} onChange={(e) => { setTxt(e.target.value); onChange(parseDuration(e.target.value)); }} />;
}

export default function ActivityForm({ sport, date, id, subtype, onClose }: Props) {
  const { data } = useApp();
  const [a, setA] = useState<Partial<Activity>>(() => blank(sport, date ?? today(), subtype));
  const [imported, setImported] = useState<Set<string>>(new Set());
  const [batch, setBatch] = useState<ImportedActivity[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newSport, setNewSport] = useState('');
  useEffect(() => { if (id) void db.activities.get(id).then((x) => x && setA(x)); }, [id]);
  const set = (p: Partial<Activity>) => setA((x) => ({ ...x, ...p }));
  const M = SPORT_META[a.sport ?? sport];
  const pace = paceOf(a as Activity), speed = speedOf(a as Activity);
  const kind = a.sport ?? sport;
  const shoes = data.shoes.filter((s) => !s.retired || s.id === a.shoeId);

  const applyImport = (imp: ImportedActivity, source: Activity['source']) => {
    const patch: Partial<Activity> = { source };
    const keys = new Set<string>();
    (['distanceKm', 'durationSec', 'avgHr', 'maxHr', 'calories', 'elevationM', 'cadence', 'powerW'] as const).forEach((k) => { if (imp[k] != null) { (patch as Record<string, unknown>)[k] = imp[k]; keys.add(k); } });
    if (imp.date) { patch.date = imp.date; keys.add('date'); }
    if (imp.time) patch.time = imp.time;
    if (imp.title) patch.title = imp.title;
    set(patch); setImported(keys);
    toast(keys.size ? `Dados extraídos: revise antes de salvar (${keys.size} campos)` : 'Nenhum dado reconhecido — preencha manualmente', keys.size ? 'info' : 'err');
  };

  const onFile = async (f: File) => {
    const name = f.name.toLowerCase();
    try {
      if (name.endsWith('.gpx')) applyImport(parseGPX(await f.text()), 'gpx');
      else if (name.endsWith('.tcx')) applyImport(parseTCX(await f.text()), 'tcx');
      else if (name.endsWith('.fit')) applyImport(parseFIT(await f.arrayBuffer()), 'fit');
      else if (name.endsWith('.csv')) {
        const rows = parseCSV(await f.text());
        if (rows.length === 1) applyImport(rows[0], 'csv'); else setBatch(rows);
      } else if (f.type.startsWith('image/')) {
        setBusy('Lendo imagem… 0%');
        const text = await ocrImage(f, (p) => setBusy(`Lendo imagem… ${Math.round(p * 100)}%`));
        setBusy(null);
        applyImport(parseActivityText(text), 'ocr');
      } else toast('Formato não suportado. Use GPX, TCX, FIT, CSV ou imagem.', 'err');
    } catch (e) {
      setBusy(null);
      toast(`Não foi possível ler o arquivo: ${(e as Error).message}. Você pode preencher manualmente.`, 'err');
    }
  };

  const isDuplicate = (x: Partial<Activity>) => data.activities.some((o) => o.id !== x.id && o.date === x.date && o.sport === x.sport &&
    Math.abs((o.distanceKm ?? 0) - (x.distanceKm ?? 0)) < 0.02 && Math.abs((o.durationSec ?? 0) - (x.durationSec ?? 0)) < 10 && (x.distanceKm != null || x.durationSec != null));

  const submit = async () => {
    if (!a.date) return toast('Informe a data', 'err');
    if (kind === 'run' && !a.distanceKm && !a.durationSec) return toast('Informe distância ou tempo', 'err');
    if (a.distanceKm != null && (a.distanceKm < 0 || a.distanceKm > 1000)) return toast('Distância inválida', 'err');
    if (a.avgHr != null && a.maxHr != null && a.avgHr > a.maxHr) return toast('FC média maior que a máxima', 'err');
    if (isDuplicate(a) && !confirm('Já existe uma atividade igual nesta data. Salvar mesmo assim?')) return;
    let hy = a;
    if (kind === 'hyrox' && !a.durationSec) {
      const sum = (a.stations ?? []).reduce((s, x) => s + (x.timeSec ?? 0), 0) + (a.transitionsSec ?? 0);
      if (sum) hy = { ...a, durationSec: sum };
    }
    await save<Activity>('activities', hy as Activity);
    toast(id ? 'Atividade atualizada' : 'Atividade salva');
    onClose();
  };

  const saveBatch = async () => {
    if (!batch) return;
    let n = 0, dup = 0;
    for (const r of batch) {
      if (!r.date) continue;
      const isRun = /run|corr/i.test(r.sportHint ?? '') || kind === 'run';
      const rec: Partial<Activity> = { ...blank(isRun ? 'run' : kind, r.date), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)), source: 'csv', title: r.title ?? undefined };
      delete (rec as Record<string, unknown>).sportHint;
      if (isDuplicate(rec)) { dup++; continue; }
      await save<Activity>('activities', rec as Activity); n++;
    }
    toast(`${n} atividade(s) importada(s)${dup ? `, ${dup} duplicada(s) ignorada(s)` : ''}`);
    onClose();
  };

  const hi = (k: string) => (imported.has(k) ? <Badge color="var(--future)">importado</Badge> : null);

  if (batch) return (
    <Sheet open onClose={onClose} title={`Revisar importação (${batch.length})`} footer={<Button variant="primary" size="lg" onClick={saveBatch}>Importar atividades</Button>}>
      <p className="text-sm text-mute mb-2">Confira os dados extraídos do CSV. Linhas sem data são ignoradas; atividades iguais já registradas não são duplicadas.</p>
      {batch.map((r, i) => (
        <div key={i} className="flex items-center gap-2 py-2 border-b border-line/50 text-sm">
          <div className="flex-1"><b>{r.date ?? 'sem data'}</b> · {r.title ?? r.sportHint ?? ''}<div className="text-xs text-mute tabular">{r.distanceKm ?? '—'} km · {fmtDuration(r.durationSec)} · FC {r.avgHr ?? '—'}</div></div>
          <IconButton label="Remover linha" onClick={() => setBatch(batch.filter((_, j) => j !== i))}><X size={14} /></IconButton>
        </div>
      ))}
    </Sheet>
  );

  return (
    <Sheet open onClose={onClose} title={<span className="flex items-center gap-2"><M.icon size={18} style={{ color: M.color }} />{id ? 'Editar' : 'Registrar'} {M.label}</span>}
      footer={<div className="flex gap-2">{id && <Button variant="danger" onClick={async () => { if (confirm('Excluir esta atividade?')) { await remove('activities', id); toast('Excluída'); onClose(); } }} icon={<Trash2 size={16} />} />}<Button variant="primary" size="lg" className="flex-1" onClick={submit}>Salvar</Button></div>}>
      <div className="space-y-3">
        {(kind === 'run' || kind === 'cardio' || kind === 'other') && !id && (
          <Card className="!bg-card2">
            <div className="flex items-center gap-3">
              <Upload size={18} className="text-accent" />
              <div className="flex-1 text-sm"><div className="font-semibold">Importar atividade</div><div className="text-xs text-mute">Print (Garmin, Strava, TrainingPeaks, esteira) ou arquivo GPX, FIT, TCX, CSV</div></div>
              <label className="inline-flex h-9 items-center rounded-xl bg-accent text-accentfg px-3 text-sm font-semibold cursor-pointer">
                Escolher<input type="file" className="hidden" accept=".gpx,.tcx,.fit,.csv,image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
              </label>
            </div>
            {busy && <div className="text-xs text-mute mt-2 flex items-center gap-2"><Loader2 size={14} className="animate-spin" />{busy}</div>}
            {imported.size > 0 && <div className="text-xs mt-2 flex items-center gap-1 text-future"><FileCheck2 size={14} />Campos importados estão marcados. Campos ausentes na origem ficaram vazios.</div>}
          </Card>
        )}

        {kind === 'other' && (
          <Field label="Modalidade">
            <div className="flex gap-2">
              <Select value={a.customSportId ?? ''} onChange={(v) => set({ customSportId: v || null, subtype: data.sports.find((s) => s.id === v)?.name ?? 'Outro' })}
                options={[{ value: '', label: 'Outro' }, ...data.sports.map((s) => ({ value: s.id, label: s.name }))]} />
            </div>
            <div className="flex gap-2 mt-2">
              <Input placeholder="Nova modalidade (ex.: Natação)" value={newSport} onChange={(e) => setNewSport(e.target.value)} />
              <Button onClick={async () => { if (!newSport.trim()) return; const s = await save<CustomSport>('sports', { name: newSport.trim(), color: '#8e8e93' }); set({ customSportId: s.id, subtype: s.name }); setNewSport(''); toast('Modalidade cadastrada'); }} icon={<Plus size={16} />} />
            </div>
          </Field>
        )}
        {kind === 'run' && <Field label="Tipo de treino"><Chips value={a.subtype ?? ''} onChange={(v) => set({ subtype: v })} options={RUN_TYPES} /></Field>}
        {kind === 'cardio' && <Field label="Modalidade"><Chips value={a.subtype ?? ''} onChange={(v) => set({ subtype: v })} options={CARDIO_TYPES} /></Field>}
        {kind === 'crossfit' && <Field label="Formato"><Chips value={a.subtype ?? ''} onChange={(v) => set({ subtype: v, format: v })} options={CROSSFIT_FORMATS} /></Field>}
        {kind === 'hyrox' && <Field label="Tipo"><Chips value={a.subtype ?? ''} onChange={(v) => set({ subtype: v, fullSimulation: v === 'Simulado' })} options={['Simulado', 'Estações', 'Treino híbrido', 'Prova']} /></Field>}

        <div className="grid grid-cols-2 gap-2">
          <Field label="Data">{hi('date')}<Input type="date" value={a.date ?? ''} max={today()} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Horário"><Input type="time" value={a.time ?? ''} onChange={(e) => set({ time: e.target.value })} /></Field>
        </div>
        {(kind === 'crossfit' || kind === 'hyrox' || kind === 'other') && <Field label="Nome do treino"><Input value={a.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder={kind === 'crossfit' ? 'Ex.: Fran' : ''} /></Field>}

        <div className="grid grid-cols-2 gap-2">
          <Field label={kind === 'hyrox' ? 'Tempo total' : 'Tempo total'} hint={kind === 'hyrox' ? 'Vazio = soma das estações' : undefined}>{hi('durationSec')}<DurationInput value={a.durationSec} onChange={(v) => set({ durationSec: v })} /></Field>
          {kind !== 'crossfit' && <Field label="Distância (km)">{hi('distanceKm')}<NumInput value={a.distanceKm} onChange={(v) => set({ distanceKm: v })} min={0} max={1000} /></Field>}
          {kind === 'crossfit' && <Field label="Rounds"><NumInput value={a.rounds} decimals={false} onChange={(v) => set({ rounds: v })} min={0} max={500} /></Field>}
        </div>
        {(pace || speed) && (
          <div className="grid grid-cols-2 gap-2 text-center">
            {kind === 'run' || kind === 'hyrox' ? <Card className="!bg-card2 !p-2"><div className="text-[11px] text-mute">Pace médio (calculado)</div><div className="font-bold tabular">{fmtPace(pace)} /km</div></Card> : null}
            <Card className="!bg-card2 !p-2"><div className="text-[11px] text-mute">Velocidade média (calculada)</div><div className="font-bold tabular">{fmtNum(speed, 1)} km/h</div></Card>
          </div>
        )}

        {kind !== 'crossfit' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="FC média (bpm)">{hi('avgHr')}<NumInput value={a.avgHr} decimals={false} min={30} max={230} onChange={(v) => set({ avgHr: v })} /></Field>
            <Field label="FC máxima (bpm)">{hi('maxHr')}<NumInput value={a.maxHr} decimals={false} min={30} max={240} onChange={(v) => set({ maxHr: v })} /></Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Calorias (kcal)">{hi('calories')}<NumInput value={a.calories} decimals={false} min={0} max={10000} onChange={(v) => set({ calories: v })} /></Field>
          <Field label="Esforço percebido (1–10)"><NumInput value={a.rpe} min={1} max={10} onChange={(v) => set({ rpe: v })} /></Field>
        </div>
        {(kind === 'run' || kind === 'cardio') && (
          <div className="grid grid-cols-2 gap-2">
            {kind === 'run' && <Field label="Elevação acumulada (m)">{hi('elevationM')}<NumInput value={a.elevationM} decimals={false} min={0} max={10000} onChange={(v) => set({ elevationM: v })} /></Field>}
            <Field label={kind === 'run' ? 'Cadência (ppm)' : 'Cadência (rpm)'}>{hi('cadence')}<NumInput value={a.cadence} decimals={false} min={0} max={300} onChange={(v) => set({ cadence: v })} /></Field>
            {kind === 'cardio' && <Field label="Potência média (W)">{hi('powerW')}<NumInput value={a.powerW} decimals={false} min={0} max={2000} onChange={(v) => set({ powerW: v })} /></Field>}
            {kind === 'cardio' && <Field label="Nível de resistência"><NumInput value={a.resistance} min={0} max={100} onChange={(v) => set({ resistance: v })} /></Field>}
          </div>
        )}
        {kind === 'run' && (
          <>
            <Field label="Tênis utilizado" hint={shoes.length ? 'A quilometragem do tênis é atualizada automaticamente.' : 'Cadastre seus tênis em Esportes › Corrida.'}>
              <Select value={a.shoeId ?? ''} onChange={(v) => set({ shoeId: v || null })} options={[{ value: '', label: 'Nenhum' }, ...shoes.map((s) => ({ value: s.id, label: `${s.brand} ${s.model}` }))]} />
            </Field>
            {(a.subtype === 'Longão' || a.subtype === 'Prova' || a.gels || a.fluidMl) && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Géis de carboidrato"><NumInput value={a.gels} decimals={false} min={0} max={20} onChange={(v) => set({ gels: v })} /></Field>
                <Field label="Hidratação (ml)"><NumInput value={a.fluidMl} decimals={false} min={0} max={10000} onChange={(v) => set({ fluidMl: v })} /></Field>
              </div>
            )}
          </>
        )}

        {kind === 'hyrox' && <HyroxStations a={a} set={set} />}
        {kind === 'crossfit' && <CrossfitMoves a={a} set={set} />}

        {(kind === 'run' || kind === 'cardio' || kind === 'other') && <Field label="Local"><Input value={a.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="Ex.: Parque, esteira da academia" /></Field>}
        <Field label="Observações"><textarea className="field min-h-20" value={a.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
    </Sheet>
  );
}

function HyroxStations({ a, set }: { a: Partial<Activity>; set: (p: Partial<Activity>) => void }) {
  const st = a.stations ?? [];
  const [custom, setCustom] = useState('');
  const upd = (i: number, p: Partial<HyroxStation>) => set({ stations: st.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const total = useMemo(() => st.reduce((s, x) => s + (x.timeSec ?? 0), 0) + (a.transitionsSec ?? 0), [st, a.transitionsSec]);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><span className="font-semibold">Estações</span><span className="text-sm text-mute tabular">Soma: {fmtDuration(total)}</span></div>
      {st.map((s, i) => (
        <div key={i} className="rounded-2xl bg-card p-3">
          <div className="flex items-center"><div className="flex-1 font-medium text-sm">{s.name}</div><IconButton label="Remover estação" onClick={() => set({ stations: st.filter((_, j) => j !== i) })}><X size={14} /></IconButton></div>
          <div className="grid grid-cols-4 gap-2 mt-1">
            <Field label="Tempo"><DurationInput value={s.timeSec} onChange={(v) => upd(i, { timeSec: v })} placeholder="m:ss" /></Field>
            <Field label="Carga kg"><NumInput value={s.load} min={0} max={500} onChange={(v) => upd(i, { load: v })} /></Field>
            <Field label="Reps"><NumInput value={s.reps} decimals={false} min={0} max={1000} onChange={(v) => upd(i, { reps: v })} /></Field>
            <Field label="Dist. m"><NumInput value={s.distanceM} decimals={false} min={0} max={50000} onChange={(v) => upd(i, { distanceM: v })} /></Field>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Select value="" onChange={(v) => v && set({ stations: [...st, { name: v, timeSec: null, load: null, reps: null, distanceM: null }] })} options={[{ value: '', label: '+ Adicionar estação' }, ...HYROX_STATIONS.map((x) => ({ value: x, label: x }))]} />
      </div>
      <div className="flex gap-2"><Input placeholder="Exercício personalizado" value={custom} onChange={(e) => setCustom(e.target.value)} /><Button icon={<Plus size={16} />} onClick={() => { if (custom.trim()) { set({ stations: [...st, { name: custom.trim(), timeSec: null, load: null, reps: null, distanceM: null }] }); setCustom(''); } }} /></div>
      <div className="grid grid-cols-2 gap-2 items-end">
        <Field label="Transições (tempo total)"><DurationInput value={a.transitionsSec} onChange={(v) => set({ transitionsSec: v })} /></Field>
        <div className="flex items-center gap-2 pb-3"><Toggle checked={!!a.fullSimulation} onChange={(v) => set({ fullSimulation: v })} label="Simulação completa" /><span className="text-sm">Simulação completa</span></div>
      </div>
    </div>
  );
}

function CrossfitMoves({ a, set }: { a: Partial<Activity>; set: (p: Partial<Activity>) => void }) {
  const mv = a.movements ?? [];
  const upd = (i: number, p: Partial<CrossfitMovement>) => set({ movements: mv.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  return (
    <div className="space-y-2">
      <Field label="Categoria"><Segmented value={(a.category || 'RX') as 'RX' | 'Scaled'} onChange={(v) => set({ category: v })} options={[{ value: 'RX', label: 'RX' }, { value: 'Scaled', label: 'Scaled' }]} /></Field>
      <div className="font-semibold">Exercícios</div>
      {mv.map((m, i) => (
        <div key={i} className="grid grid-cols-[1fr_72px_64px_40px] gap-2 items-center">
          <Input value={m.name} placeholder="Movimento" onChange={(e) => upd(i, { name: e.target.value })} />
          <NumInput value={m.load} placeholder="kg" min={0} max={500} onChange={(v) => upd(i, { load: v })} />
          <NumInput value={m.reps} placeholder="reps" decimals={false} min={0} max={1000} onChange={(v) => upd(i, { reps: v })} />
          <IconButton label="Remover" onClick={() => set({ movements: mv.filter((_, j) => j !== i) })}><X size={14} /></IconButton>
        </div>
      ))}
      <Button className="w-full" icon={<Plus size={16} />} onClick={() => set({ movements: [...mv, { name: '', load: null, reps: null }] })}>Adicionar movimento</Button>
      <div className="flex items-center gap-2"><Toggle checked={!!a.isPR} onChange={(v) => set({ isPR: v })} label="Recorde pessoal" /><span className="text-sm">Marcar como recorde pessoal</span></div>
    </div>
  );
}
