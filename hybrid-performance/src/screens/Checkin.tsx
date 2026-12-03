import { useState } from 'react';
import { useApp } from '../app-context';
import { Sheet, Field, Scale, NumInput, Button, Card } from '../components/ui';
import { save, remove } from '../db/db';
import type { Checkin } from '../db/types';
import { computeReadiness } from '../lib/readiness';
import { fmtLongDate, today } from '../lib/date';
import { toast } from '../components/toast';

export default function CheckinSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const { data: d } = useApp();
  const existing = d.checkins.find((c) => c.date === date);
  const [c, setC] = useState<Partial<Checkin>>(existing ?? { date, sleepHours: null, sleepQuality: null, energy: null, fatigue: null, soreness: null, stress: null, rhr: null, hrv: null });
  const set = (p: Partial<Checkin>) => setC((x) => ({ ...x, ...p }));
  const preview = computeReadiness({ ...(c as Checkin) }, d.checkins);
  return (
    <Sheet open onClose={onClose} title={`Check-in · ${date === today() ? 'hoje' : fmtLongDate(date)}`} footer={
      <div className="flex gap-2">{existing && <Button variant="danger" onClick={async () => { await remove('checkins', existing.id); onClose(); }}>Excluir</Button>}
        <Button variant="primary" size="lg" className="flex-1" onClick={async () => { await save<Checkin>('checkins', c as Checkin); toast('Check-in salvo'); onClose(); }}>Salvar</Button></div>}>
      <div className="space-y-4">
        <Field label="Horas de sono"><NumInput value={c.sleepHours} min={0} max={16} onChange={(v) => set({ sleepHours: v })} placeholder="ex.: 6,5" /></Field>
        <Field label="Qualidade do sono"><Scale value={c.sleepQuality ?? null} onChange={(v) => set({ sleepQuality: v })} min={1} max={5} labels={['ruim', 'ótima']} /></Field>
        <Field label="Disposição"><Scale value={c.energy ?? null} onChange={(v) => set({ energy: v })} min={1} max={5} labels={['baixa', 'alta']} /></Field>
        <Field label="Fadiga muscular"><Scale value={c.fatigue ?? null} onChange={(v) => set({ fatigue: v })} min={1} max={5} labels={['nenhuma', 'muita']} /></Field>
        <Field label="Dor muscular"><Scale value={c.soreness ?? null} onChange={(v) => set({ soreness: v })} min={1} max={5} labels={['nenhuma', 'muita']} /></Field>
        <Field label="Estresse"><Scale value={c.stress ?? null} onChange={(v) => set({ stress: v })} min={1} max={5} labels={['baixo', 'alto']} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="FC de repouso (opcional)"><NumInput value={c.rhr} decimals={false} min={25} max={140} onChange={(v) => set({ rhr: v })} placeholder="bpm" /></Field>
          <Field label="HRV (opcional)"><NumInput value={c.hrv} decimals={false} min={5} max={300} onChange={(v) => set({ hrv: v })} placeholder="ms" /></Field>
        </div>
        {preview && (
          <Card className="!bg-card2">
            <div className="font-semibold">{preview.label} · {preview.score}/100</div>
            {preview.factors.map((f) => <div key={f} className="text-xs text-mute">• {f}</div>)}
            <div className="text-[11px] text-mute mt-1">Estimativa simples baseada nos seus registros — não é uma avaliação médica. Dor persistente ou sintomas incomuns: procure um profissional.</div>
          </Card>
        )}
      </div>
    </Sheet>
  );
}
