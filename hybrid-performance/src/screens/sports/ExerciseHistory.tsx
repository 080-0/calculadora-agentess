import { Sheet, Empty, Card } from '../../components/ui';
import { useApp } from '../../app-context';
import { exerciseHistory, exerciseRecords } from '../../lib/strength';
import { fmtDate, fmtNum } from '../../lib/date';
import { TrendChart, ChartCard } from '../../components/charts';
import { SET_TYPE_LABEL } from '../../lib/strength';
import { History } from 'lucide-react';

export default function ExerciseHistory({ exerciseId, name, onClose }: { exerciseId: string; name: string; onClose: () => void }) {
  const { data } = useApp();
  const hist = exerciseHistory(data.workouts, exerciseId);
  const rec = exerciseRecords(hist);
  const chron = [...hist].reverse();
  return (
    <Sheet open onClose={onClose} title={`Histórico · ${name}`}>
      {hist.length === 0 ? <Empty icon={<History size={20} />} title="Sem registros" text="Os treinos salvos com este exercício aparecerão aqui." /> : (
        <div className="space-y-3">
          <Card className="!bg-card2 grid grid-cols-3 gap-2 text-center">
            <div><div className="text-[11px] text-mute">Maior carga</div><div className="font-bold tabular">{fmtNum(rec.maxLoad, 1)} kg</div><div className="text-[11px] text-mute">× {rec.maxLoadReps ?? '—'}</div></div>
            <div><div className="text-[11px] text-mute">1RM estimado</div><div className="font-bold tabular">{fmtNum(rec.bestE1rm, 1)} kg</div><div className="text-[11px] text-mute">Epley (estimativa)</div></div>
            <div><div className="text-[11px] text-mute">Maior volume</div><div className="font-bold tabular">{fmtNum(rec.bestVolume)} kg</div><div className="text-[11px] text-mute">sessão completa</div></div>
          </Card>
          <ChartCard title="Carga máxima por sessão" sub="kg">
            <TrendChart data={chron.map((h) => ({ x: h.workout.date, y: h.stats.topLoad }))} unit="kg" />
          </ChartCard>
          {hist.map((h) => (
            <div key={h.workout.id + h.ex.exerciseId} className="border-b border-line/50 pb-2">
              <div className="flex justify-between text-sm"><b>{fmtDate(h.workout.date, { day: '2-digit', month: 'short', year: 'numeric' })}</b><span className="text-mute">{h.workout.templateName.split(' — ')[0]}</span></div>
              {h.ex.mode === 'quick' ? (
                <div className="text-sm text-mute">Modo rápido: {h.ex.quick.topLoad ?? '—'} kg × {h.ex.quick.reps ?? '—'} · {h.ex.quick.setsDone ?? '—'} séries · esforço {h.ex.quick.rpe ?? '—'}</div>
              ) : (
                <div className="flex flex-wrap gap-1 mt-1">
                  {h.ex.sets.filter((s) => s.done).map((s, i) => (
                    <span key={i} className="text-xs rounded-lg bg-card2 px-2 py-1 tabular">{s.load ?? 0}×{s.reps ?? 0}{s.rir != null ? ` @${s.rir}` : ''}{s.type !== 'work' ? ` · ${SET_TYPE_LABEL[s.type]}` : ''}</span>
                  ))}
                </div>
              )}
              {h.ex.notes && <div className="text-xs text-mute mt-1">“{h.ex.notes}”</div>}
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
