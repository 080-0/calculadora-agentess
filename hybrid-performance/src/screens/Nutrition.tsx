import { useApp } from '../app-context';
import { Segmented } from '../components/ui';
import Diet from './nutrition/Diet';
import Gut from './nutrition/Gut';
import Fasting from './nutrition/Fasting';
import DietPlan from './nutrition/DietPlan';

const SUBS = [
  { value: 'diet', label: 'Diário' }, { value: 'gut', label: 'Saúde intestinal' }, { value: 'fasting', label: 'Jejum' }, { value: 'plan', label: 'Plano' },
] as const;
type Sub = (typeof SUBS)[number]['value'];

export default function Nutrition() {
  const { sub, setTab } = useApp();
  const cur: Sub = (SUBS.find((s) => s.value === sub)?.value ?? 'diet');
  const View = { diet: Diet, gut: Gut, fasting: Fasting, plan: DietPlan }[cur];
  return (
    <div>
      <div className="sticky top-[calc(max(env(safe-area-inset-top),12px)+48px)] z-20 bg-bg pb-2 -mx-4 px-4">
        <Segmented value={cur} onChange={(v) => setTab('nutrition', v)} options={SUBS.map((s) => ({ ...s }))} />
      </div>
      <View />
    </div>
  );
}
