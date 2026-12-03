import { useState } from 'react';
import { Plus, Bike, Zap, Flame, Activity as ActIcon, Trophy } from 'lucide-react';
import { useApp } from '../../app-context';
import { Button, SectionTitle, Empty, Card, Stat, Chips, Badge } from '../../components/ui';
import { ChartCard, TrendChart } from '../../components/charts';
import { ActivityRow } from './Run';
import { SPORT_META, speedOf, HYROX_STATIONS } from '../../lib/sports';
import { fmtDuration, fmtNum, fmtDate } from '../../lib/date';
import type { Activity, SportKind } from '../../db/types';

function useList(kind: SportKind) {
  const { data } = useApp();
  return data.activities.filter((a) => a.sport === kind).sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? ''));
}
const chron = (xs: Activity[]) => [...xs].reverse();

export function Cardio() {
  const app = useApp();
  const all = useList('cardio');
  const types = ['Todos', ...new Set(all.map((a) => a.subtype))];
  const [type, setType] = useState('Todos');
  const list = type === 'Todos' ? all : all.filter((a) => a.subtype === type);
  const c = SPORT_META.cardio.color;
  return (
    <div className="space-y-3">
      <Button variant="primary" size="lg" icon={<Plus size={18} />} onClick={() => app.openActivity('cardio')}>Registrar Bike/Cardio</Button>
      {all.length === 0 ? <Empty icon={<Bike size={20} />} title="Nenhuma sessão registrada" text="Bike, ciclismo, spinning, esteira, elíptico, escada, remo e outros." /> : (
        <>
          <Chips value={type} onChange={setType} options={types} />
          <div className="grid grid-cols-2 gap-3">
            <Card><Stat label="Sessões" value={list.length} /></Card>
            <Card><Stat label="Tempo total" value={fmtDuration(list.reduce((s, a) => s + (a.durationSec ?? 0), 0), false)} /></Card>
          </div>
          <ChartCard title="Duração" sub="minutos"><TrendChart data={chron(list).map((a) => ({ x: a.date, y: a.durationSec ? a.durationSec / 60 : null }))} unit="min" color={c} /></ChartCard>
          <ChartCard title="Distância" sub="km"><TrendChart data={chron(list).map((a) => ({ x: a.date, y: a.distanceKm }))} unit="km" color={c} /></ChartCard>
          <ChartCard title="Potência média" sub="watts"><TrendChart data={chron(list).map((a) => ({ x: a.date, y: a.powerW ?? null }))} unit="W" color={c} emptyText="Registre a potência (W) para acompanhar a evolução." /></ChartCard>
          <ChartCard title="Velocidade média" sub="km/h"><TrendChart data={chron(list).map((a) => ({ x: a.date, y: speedOf(a) }))} unit="km/h" color={c} /></ChartCard>
          <ChartCard title="Frequência cardíaca média" sub="bpm"><TrendChart data={chron(list).map((a) => ({ x: a.date, y: a.avgHr }))} unit="bpm" color="var(--bad)" /></ChartCard>
          <SectionTitle>Sessões</SectionTitle>
          <div className="space-y-2">{list.map((a) => <ActivityRow key={a.id} a={a} onClick={() => app.openActivity('cardio', { id: a.id })} />)}</div>
        </>
      )}
    </div>
  );
}

export function Hyrox() {
  const app = useApp();
  const list = useList('hyrox');
  const [station, setStation] = useState(HYROX_STATIONS[0]);
  const sims = chron(list.filter((a) => a.fullSimulation && a.durationSec));
  const stationHist = chron(list).flatMap((a) => (a.stations ?? []).filter((s) => s.name === station && s.timeSec).map((s) => ({ x: a.date, y: s.timeSec })));
  const best = sims.reduce<Activity | null>((m, a) => (!m || a.durationSec! < m.durationSec! ? a : m), null);
  const c = SPORT_META.hyrox.color;
  return (
    <div className="space-y-3">
      <Button variant="primary" size="lg" icon={<Plus size={18} />} onClick={() => app.openActivity('hyrox')}>Registrar treino HYROX</Button>
      {list.length === 0 ? <Empty icon={<Zap size={20} />} title="Nenhum treino HYROX" text="Registre simulados completos, estações isoladas ou treinos híbridos personalizados." /> : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Card><Stat label="Treinos" value={list.length} /></Card>
            <Card><Stat label="Melhor simulação" value={best ? fmtDuration(best.durationSec) : '—'} sub={best ? fmtDate(best.date) : 'sem simulação completa'} /></Card>
          </div>
          <ChartCard title="Tempo total — simulações completas" sub="menor = melhor"><TrendChart data={sims.map((a) => ({ x: a.date, y: a.durationSec }))} fmt={(v) => fmtDuration(v)} reversed color={c} /></ChartCard>
          <ChartCard title="Histórico por estação" sub="tempo">
            <div className="mb-2"><Chips value={station} onChange={setStation} options={HYROX_STATIONS} /></div>
            <TrendChart data={stationHist} fmt={(v) => fmtDuration(v)} reversed color={c} emptyText={`Registre o tempo de ${station} em pelo menos dois treinos.`} />
          </ChartCard>
          <SectionTitle>Treinos</SectionTitle>
          <div className="space-y-2">{list.map((a) => <ActivityRow key={a.id} a={a} onClick={() => app.openActivity('hyrox', { id: a.id })} />)}</div>
        </>
      )}
    </div>
  );
}

export function Crossfit() {
  const app = useApp();
  const list = useList('crossfit');
  const prs = list.filter((a) => a.isPR);
  return (
    <div className="space-y-3">
      <Button variant="primary" size="lg" icon={<Plus size={18} />} onClick={() => app.openActivity('crossfit')}>Registrar treino CrossFit</Button>
      {list.length === 0 ? <Empty icon={<Flame size={20} />} title="Nenhum treino CrossFit" text="WOD, AMRAP, EMOM, For Time, Strength, técnico e personalizado." /> : (
        <>
          {prs.length > 0 && (
            <Card>
              <div className="flex items-center gap-2 font-semibold mb-2"><Trophy size={16} className="text-warn" />Recordes pessoais</div>
              {prs.map((a) => <div key={a.id} className="text-sm py-0.5">{a.title || a.subtype} — {a.durationSec ? fmtDuration(a.durationSec) : a.rounds ? `${a.rounds} rounds` : ''} <span className="text-mute">({fmtDate(a.date)}{a.category ? ` · ${a.category}` : ''})</span></div>)}
            </Card>
          )}
          <SectionTitle>Treinos</SectionTitle>
          <div className="space-y-2">{list.map((a) => (
            <div key={a.id} className="relative">
              <ActivityRow a={a} onClick={() => app.openActivity('crossfit', { id: a.id })} />
              {a.category && <span className="absolute right-3 bottom-2"><Badge color={a.category === 'RX' ? 'var(--accent)' : 'var(--mute)'}>{a.category}</Badge></span>}
            </div>
          ))}</div>
        </>
      )}
    </div>
  );
}

export function Other() {
  const app = useApp();
  const list = useList('other');
  const counts = app.data.sports.map((s) => ({ s, n: list.filter((a) => a.customSportId === s.id).length }));
  return (
    <div className="space-y-3">
      <Button variant="primary" size="lg" icon={<Plus size={18} />} onClick={() => app.openActivity('other')}>Registrar outro esporte</Button>
      {counts.length > 0 && (
        <Card>
          <div className="font-semibold mb-1">Modalidades cadastradas</div>
          {counts.map(({ s, n }) => <div key={s.id} className="flex justify-between text-sm py-0.5"><span>{s.name}</span><span className="text-mute">{n} registro(s)</span></div>)}
          <p className="text-xs text-mute mt-2">Cadastre novas modalidades no formulário de registro.</p>
        </Card>
      )}
      {list.length === 0 ? <Empty icon={<ActIcon size={20} />} title="Nenhum registro" text="Natação, futebol, trilha, yoga… cadastre qualquer modalidade." /> :
        <div className="space-y-2">{list.map((a) => <ActivityRow key={a.id} a={a} onClick={() => app.openActivity('other', { id: a.id })} />)}</div>}
    </div>
  );
}
