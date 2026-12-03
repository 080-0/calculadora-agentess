import { useApp } from '../app-context';
import { Segmented } from '../components/ui';
import type { SportKind } from '../db/types';
import Strength from './sports/Strength';
import Run from './sports/Run';
import { Cardio, Hyrox, Crossfit, Other } from './sports/OtherSports';

const SUBS: { value: SportKind; label: string }[] = [
  { value: 'strength', label: 'Musculação' }, { value: 'run', label: 'Corrida' }, { value: 'cardio', label: 'Bike/Cardio' },
  { value: 'hyrox', label: 'HYROX' }, { value: 'crossfit', label: 'CrossFit' }, { value: 'other', label: 'Outros' },
];

export default function Sports() {
  const { sub, setTab } = useApp();
  const cur = (SUBS.find((s) => s.value === sub)?.value ?? 'strength') as SportKind;
  const View = { strength: Strength, run: Run, cardio: Cardio, hyrox: Hyrox, crossfit: Crossfit, other: Other }[cur];
  return (
    <div>
      <div className="sticky top-[calc(max(env(safe-area-inset-top),12px)+48px)] z-20 bg-bg pb-2 -mx-4 px-4">
        <Segmented value={cur} onChange={(v) => setTab('sports', v)} options={SUBS} />
      </div>
      <View key={cur} />
    </div>
  );
}
