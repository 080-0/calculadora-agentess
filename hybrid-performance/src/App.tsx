import { useCallback, useEffect, useMemo, useState } from 'react';
import { Home as HomeIcon, Dumbbell, Apple, TrendingUp, User, CalendarDays } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { warmExerciseImages } from './lib/exercise-library';
import { setRegistration, checkForUpdate } from './lib/app-update';
import { AppCtx, type AppApi, type Tab } from './app-context';
import { useData } from './lib/data';
import { db, save, remove } from './db/db';
import type { SportKind, Workout } from './db/types';
import { cx, IconButton } from './components/ui';
import { Toaster, toast } from './components/toast';
import Home from './screens/Home';
import Sports from './screens/Sports';
import Nutrition from './screens/Nutrition';
import Evolution from './screens/Evolution';
import Profile from './screens/Profile';
import { CalendarSheet, DaySheet } from './screens/Calendar';
import ActiveWorkout from './screens/sports/ActiveWorkout';
import ActivityForm from './screens/sports/ActivityForm';
import CheckinSheet from './screens/Checkin';
import { today } from './lib/date';
import { buildWorkout } from './lib/workout-builder';
import { initSync } from './lib/sync';

const TABS: { id: Tab; label: string; icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Início', icon: HomeIcon },
  { id: 'sports', label: 'Esportes', icon: Dumbbell },
  { id: 'nutrition', label: 'Nutrição', icon: Apple },
  { id: 'evolution', label: 'Evolução', icon: TrendingUp },
  { id: 'profile', label: 'Perfil', icon: User },
];
const TITLES: Record<Tab, string> = { home: 'Hybrid Performance', sports: 'Esportes', nutrition: 'Nutrição', evolution: 'Evolução', profile: 'Perfil' };

export default function App() {
  const data = useData();
  const [tab, setTabState] = useState<Tab>(() => (sessionStorage.getItem('tab') as Tab) || 'home');
  const [sub, setSub] = useState<string | undefined>(() => sessionStorage.getItem('sub') || undefined);
  const [calendar, setCalendar] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [workoutId, setWorkoutId] = useState<string | null>(null);
  const [activity, setActivity] = useState<{ sport: SportKind; date?: string; id?: string; subtype?: string } | null>(null);
  const [checkin, setCheckin] = useState<string | null>(null);

  useRegisterSW({
    onOfflineReady: () => toast('App pronto para uso offline', 'info'),
    // no iPhone o app instalado fica suspenso em segundo plano: verifica versão nova ao voltar e a cada 30 min
    onRegisteredSW: (_url, r) => {
      setRegistration(r);
      void checkForUpdate();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkForUpdate(); });
      setInterval(() => void checkForUpdate(), 30 * 60 * 1000);
    },
  });
  useEffect(() => { void initSync(); }, []);
  useEffect(() => { if (data) document.documentElement.dataset.theme = data.profile.theme; }, [data?.profile.theme]);
  // imagens ampliadas dos exercícios dos treinos ativos → cache offline (uma vez por exercício)
  const tplExKey = data ? data.templates.filter((t) => !t.archived).flatMap((t) => t.items.map((i) => i.exerciseId)).join() + '|' + data.exercises.map((e) => e.libraryId ?? '').join() : '';
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.templates.filter((t) => !t.archived).flatMap((t) => t.items.map((i) => i.exerciseId)));
    const t = setTimeout(() => warmExerciseImages(data.exercises.filter((e) => ids.has(e.id))), 4000);
    return () => clearTimeout(t);
  }, [tplExKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTab = useCallback((t: Tab, s?: string) => {
    setTabState(t); setSub(s); sessionStorage.setItem('tab', t); s ? sessionStorage.setItem('sub', s) : sessionStorage.removeItem('sub');
    window.scrollTo({ top: 0 });
  }, []);

  const startWorkout = useCallback(async (templateId: string | null, date = today()) => {
    const open = await db.workouts.where('status').equals('in_progress').first();
    if (open) {
      if (open.templateId === templateId && open.date === date) { setWorkoutId(open.id); return; }
      if (window.confirm(`Há um treino em andamento (${open.templateName}).\n\nOK = retomar esse treino\nCancelar = descartá-lo e iniciar o novo`)) { setWorkoutId(open.id); return; }
      await remove('workouts', open.id);
    }
    const [tpl, exercises, workouts, profile, body] = await Promise.all([
      templateId ? db.templates.get(templateId) : undefined, db.exercises.toArray(), db.workouts.toArray(), db.profile.get('me'), db.body.toArray(),
    ]);
    const w = buildWorkout({ template: tpl ?? null, exercises, history: workouts, profile: profile!, body, date });
    const saved = await save<Workout>('workouts', w);
    setWorkoutId(saved.id);
  }, []);

  const api: AppApi | null = useMemo(() => data ? ({
    data, tab, sub, setTab,
    openCalendar: () => setCalendar(true),
    openDay: (d) => setDay(d),
    startWorkout,
    openWorkout: (id) => setWorkoutId(id),
    openActivity: (sport, opts) => setActivity({ sport, ...opts }),
    openCheckin: (d) => setCheckin(d ?? today()),
  }) : null, [data, tab, sub, setTab, startWorkout]);

  // retoma automaticamente um treino em andamento ao abrir o app
  useEffect(() => {
    void db.workouts.where('status').equals('in_progress').first().then((w) => { if (w) toast(`Treino em andamento: ${w.templateName}. Toque em “Retomar” no Início.`, 'info'); });
  }, []);

  if (!api) return <div className="h-full grid place-items-center text-mute">Carregando…</div>;
  const Screen = { home: Home, sports: Sports, nutrition: Nutrition, evolution: Evolution, profile: Profile }[tab];

  return (
    <AppCtx.Provider value={api}>
      <div className="mx-auto max-w-xl min-h-full flex flex-col">
        <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur-xl pt-safe px-4 pb-2 flex items-center gap-2 no-print">
          <h1 className="flex-1 text-[28px] font-bold tracking-tight truncate">{TITLES[tab]}</h1>
          <IconButton label="Calendário" onClick={() => setCalendar(true)}><CalendarDays size={20} /></IconButton>
        </header>
        <main className="flex-1 px-4 pb-28">
          <Screen key={tab} />
        </main>
        <nav className="fixed bottom-0 inset-x-0 z-40 bg-bg/90 backdrop-blur-xl border-t border-line/60 pb-safe no-print">
          <div className="mx-auto max-w-xl grid grid-cols-5">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setTab(id)} className={cx('flex flex-col items-center gap-0.5 pt-2 pb-1 text-[10px] font-medium transition', tab === id ? 'text-accent' : 'text-mute')} aria-current={tab === id}>
                <Icon size={24} strokeWidth={tab === id ? 2.4 : 1.8} />
                {label}
              </button>
            ))}
          </div>
        </nav>
      </div>
      <CalendarSheet open={calendar} onClose={() => setCalendar(false)} />
      {day && <DaySheet date={day} onClose={() => setDay(null)} />}
      {activity && <ActivityForm {...activity} onClose={() => setActivity(null)} />}
      {checkin && <CheckinSheet date={checkin} onClose={() => setCheckin(null)} />}
      {workoutId && <ActiveWorkout id={workoutId} onClose={() => setWorkoutId(null)} />}
      <Toaster />
    </AppCtx.Provider>
  );
}
