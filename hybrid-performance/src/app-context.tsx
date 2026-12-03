import { createContext, useContext } from 'react';
import type { AllData } from './lib/data';
import type { SportKind } from './db/types';

export type Tab = 'home' | 'sports' | 'nutrition' | 'evolution' | 'profile';
export type SportTab = SportKind;

export interface AppApi {
  data: AllData;
  tab: Tab;
  setTab: (t: Tab, sub?: string) => void;
  sub: string | undefined;
  openCalendar: () => void;
  openDay: (date: string) => void;
  /** inicia (ou retoma) um treino de musculação */
  startWorkout: (templateId: string | null, date?: string) => Promise<void>;
  openWorkout: (id: string) => void;
  openActivity: (sport: SportKind, opts?: { date?: string; id?: string; subtype?: string }) => void;
  openCheckin: (date?: string) => void;
}
export const AppCtx = createContext<AppApi>(null as unknown as AppApi);
export const useApp = () => useContext(AppCtx);
