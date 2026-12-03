import { useEffect, useState } from 'react';
import { Play, Square, Trash2, Info } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, Toggle, Ring, SectionTitle, Empty, Chips, NumInput, Field, IconButton } from '../../components/ui';
import { save, remove } from '../../db/db';
import type { Fast, Profile } from '../../db/types';
import { fmtDuration, fmtNum } from '../../lib/date';
import { toast } from '../../components/toast';

const PROTOCOLS: Record<string, number> = { '12:12': 12, '14:10': 14, '16:8': 16 };

export default function Fasting() {
  const { data: d } = useApp();
  const [now, setNow] = useState(Date.now());
  const [protocol, setProtocol] = useState('12:12');
  const [customH, setCustomH] = useState<number | null>(13);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const fasts = [...d.fasts].sort((a, b) => b.start - a.start);
  const active = fasts.find((f) => f.end == null);
  const enabled = d.profile.fastingEnabled;

  if (!enabled) return (
    <Card className="space-y-3">
      <div className="flex items-center gap-3"><div className="flex-1"><div className="font-semibold">Jejum intermitente (opcional)</div><div className="text-sm text-mute">Ferramenta desativada. Não há meta obrigatória.</div></div>
        <Toggle checked={false} onChange={() => save<Profile>('profile', { ...d.profile, fastingEnabled: true })} label="Ativar jejum" /></div>
      <div className="text-xs text-mute flex gap-1"><Info size={14} className="shrink-0" />Com treinos às 05h e meta de 160 g de proteína, a prioridade é alimentação adequada, recuperação muscular e desempenho. Use o jejum apenas se fizer sentido para você.</div>
    </Card>
  );

  const elapsed = active ? (now - active.start) / 1000 : 0;
  const target = active ? active.targetHours * 3600 : 0;
  const lastEnded = fasts.find((f) => f.end != null);
  const windowSec = !active && lastEnded ? (now - lastEnded.end!) / 1000 : null;

  return (
    <div className="space-y-3">
      <Card className="flex flex-col items-center gap-3 py-6">
        <Ring value={elapsed} max={target || 1} size={180} stroke={12}>
          <div>
            <div className="text-xs text-mute">{active ? 'Em jejum' : 'Janela alimentar'}</div>
            <div className="text-3xl font-bold tabular">{active ? fmtDuration(elapsed) : windowSec != null ? fmtDuration(windowSec) : '—'}</div>
            {active && <div className="text-xs text-mute">meta {active.targetHours} h · {active.protocol}</div>}
          </div>
        </Ring>
        {active ? (
          <>
            {elapsed < target && <div className="text-sm text-mute">Faltam {fmtDuration(target - elapsed, false)}</div>}
            <Button variant="primary" size="lg" icon={<Square size={16} />} onClick={async () => { await save<Fast>('fasts', { ...active, end: Date.now() }); toast(`Jejum encerrado: ${fmtDuration((Date.now() - active.start) / 1000, false)}`); }}>Encerrar jejum</Button>
          </>
        ) : (
          <div className="w-full space-y-3">
            <Chips value={protocol} onChange={setProtocol} options={['12:12', '14:10', '16:8', 'Personalizado']} />
            {protocol === 'Personalizado' && <Field label="Horas de jejum"><NumInput value={customH} min={1} max={48} onChange={setCustomH} /></Field>}
            <Button variant="primary" size="lg" icon={<Play size={16} />} onClick={async () => {
              const h = PROTOCOLS[protocol] ?? customH ?? 12;
              await save<Fast>('fasts', { start: Date.now(), end: null, protocol: protocol === 'Personalizado' ? `${h}h` : protocol, targetHours: h });
              toast('Jejum iniciado');
            }}>Iniciar jejum</Button>
          </div>
        )}
      </Card>
      <Card className="flex items-center gap-3"><div className="flex-1 text-sm">Ferramenta de jejum ativa</div><Toggle checked onChange={() => save<Profile>('profile', { ...d.profile, fastingEnabled: false })} label="Desativar jejum" /></Card>
      <SectionTitle>Histórico</SectionTitle>
      {fasts.filter((f) => f.end).length === 0 ? <Empty title="Nenhum jejum concluído" /> : fasts.filter((f) => f.end).slice(0, 30).map((f) => {
        const dur = (f.end! - f.start) / 3600000;
        return (
          <Card key={f.id} className="!p-3">
            <div className="flex items-center gap-2">
              <div className="flex-1"><div className="text-sm font-semibold">{new Date(f.start).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} · {f.protocol}</div>
                <div className="text-xs text-mute">{new Date(f.start).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} → {new Date(f.end!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div></div>
              <div className="font-bold tabular">{fmtNum(dur, 1)} h</div>
              <IconButton label="Excluir" onClick={() => remove('fasts', f.id)}><Trash2 size={14} /></IconButton>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
