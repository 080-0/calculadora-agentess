export type ID = string;
/** Campos de controle presentes em todos os registros persistidos. */
export interface Base {
  id: ID;
  createdAt: number;
  updatedAt: number;
  /** 0 = alteração pendente de sincronização, 1 = sincronizado */
  sync: 0 | 1;
}

export type SportKind = 'strength' | 'run' | 'cardio' | 'hyrox' | 'crossfit' | 'other';
export type LoadType = 'per_dumbbell' | 'total' | 'machine' | 'bodyweight';
export type SetType = 'warmup' | 'work' | 'drop' | 'failure';

export interface Profile extends Base {
  name: string;
  age: number;
  heightCm: number;
  startWeight: number;
  goal: string;
  health: string;
  supplement: string;
  wakeTime: string;
  /** índice 0 = domingo ... 6 = sábado */
  kcalByWeekday: number[];
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  waterTargetMl: number;
  weeklyTargets: { strength: number; run: number; cardio: number };
  theme: 'dark' | 'light';
  defaultRestSec: number;
  adaptationStart: string | null;
  adaptationWeeks: number;
  fastingEnabled: boolean;
  achievementsEnabled: boolean;
  lastBackupAt: number | null;
}

export interface Exercise extends Base {
  name: string;
  muscleGroup: string;
  instructions: string;
  loadType: LoadType;
  restSec: number;
  /** foto/ilustração enviada pelo usuário (dataURL) */
  image?: string | null;
  /** ilustração da biblioteca universal escolhida manualmente; null = sem imagem da biblioteca; ausente = associação automática pelo nome */
  libraryId?: string | null;
  notes?: string;
}

export interface TemplateItem { exerciseId: ID; sets: number; repMin: number; repMax: number; restSec?: number }
export interface Template extends Base {
  code: string;
  name: string;
  items: TemplateItem[];
  order: number;
  archived?: boolean;
}

export interface PlanSlot extends Base {
  weekday: number; // 0 = domingo
  time: string; // HH:MM ou '' (noite, etc.)
  period: 'manhã' | 'tarde' | 'noite' | '';
  kind: SportKind | 'rest';
  label: string;
  templateId?: ID | null;
  optional?: boolean;
  /** vigência: preserva o histórico quando o plano muda */
  validFrom: string;
  validTo: string | null;
}

export interface PlanOverride extends Base {
  /** data original */
  date: string;
  slotId: ID;
  action: 'skip' | 'move';
  toDate?: string | null;
  toTime?: string | null;
}

export interface SetLog { load: number | null; reps: number | null; rir: number | null; type: SetType; done: boolean }
export interface QuickLog { topLoad: number | null; reps: number | null; setsDone: number | null; rpe: number | null }
export interface WorkoutExercise {
  exerciseId: ID;
  name: string;
  muscleGroup: string;
  loadType: LoadType;
  plannedSets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  mode: 'quick' | 'detailed';
  sets: SetLog[];
  quick: QuickLog;
  done: boolean;
  notes: string;
  substitutedFrom?: string;
}
export interface Workout extends Base {
  date: string;
  templateId: ID | null;
  templateName: string;
  status: 'in_progress' | 'done';
  startedAt: number;
  endedAt: number | null;
  pausedAt: number | null;
  pausedMs: number;
  durationSec: number;
  bodyWeight: number | null;
  exercises: WorkoutExercise[];
  notes: string;
  rpe: number | null;
}

export interface HyroxStation { name: string; timeSec: number | null; load: number | null; reps: number | null; distanceM: number | null }
export interface CrossfitMovement { name: string; load: number | null; reps: number | null }

export interface Activity extends Base {
  date: string;
  time?: string;
  sport: SportKind;
  /** tipo de treino (rodagem, intervalado...) ou modalidade cardio */
  subtype: string;
  customSportId?: ID | null;
  title?: string;
  durationSec: number | null;
  distanceKm: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  elevationM: number | null;
  cadence: number | null;
  rpe: number | null;
  powerW?: number | null;
  resistance?: number | null;
  shoeId?: ID | null;
  location?: string;
  notes?: string;
  source?: 'manual' | 'gpx' | 'tcx' | 'fit' | 'csv' | 'ocr';
  // HYROX
  stations?: HyroxStation[];
  transitionsSec?: number | null;
  fullSimulation?: boolean;
  // CrossFit
  format?: string;
  movements?: CrossfitMovement[];
  rounds?: number | null;
  category?: 'RX' | 'Scaled' | '';
  isPR?: boolean;
  // corrida: géis/hidratação
  gels?: number | null;
  fluidMl?: number | null;
}

export interface Shoe extends Base {
  brand: string;
  model: string;
  purchaseDate: string;
  initialKm: number;
  usage: string;
  limitKm: number;
  retired: boolean;
}

export interface FoodItem { name: string; grams: number; kcal: number; p: number; c: number; f: number; estimated: boolean; note?: string }
export interface DietMeal extends Base { name: string; time: string; items: FoodItem[]; order: number; notes?: string }
export interface Food extends Base {
  name: string;
  aliases: string[];
  /** valores por 100 g (ou 100 ml) */
  kcal: number; p: number; c: number; f: number;
  unitName?: string; unitGrams?: number;
  tags?: string[];
  barcode?: string;
  custom?: boolean;
  /** de onde vêm os valores (ex.: "TACO: arroz tipo 1 cozido", "receita estimada…") */
  source?: string;
  /** peso de 1 colher cheia (g) por tipo de colher */
  spoon?: { sopa?: number; servir?: number; cha?: number; sobremesa?: number };
  /** o que o prato já inclui (ex.: pratinho inclui arroz, farofa e vinagrete) */
  includes?: string[];
  /** palavra herdada por itens seguintes ("1 espeto de frango, 1 de carne") */
  head?: string;
  /** referência pessoal ("meu espetinho de carne"): tem prioridade sobre a base */
  personal?: boolean;
  ingredients?: string;
  prep?: string;
  photoId?: string | null;
  /** histórico de correções feitas pelo usuário */
  corrections?: string[];
  /** catálogo embutido (não fica no banco): 'taco' ou 'regional' */
  catalog?: 'taco' | 'regional';
}
/** Atalho de refeição frequente (ex.: "Churrasquinho habitual"). */
export interface MealShortcut extends Base { name: string; items: FoodItem[]; order: number; icon?: string }
export interface MealLog extends Base {
  date: string;
  time: string;
  name: string;
  planMealId: ID | null;
  items: FoodItem[];
  /** true = idêntico ao planejado; false = alterado/fora do plano */
  asPlanned: boolean;
  source: 'plan' | 'manual' | 'text' | 'label' | 'barcode' | 'shortcut' | 'import' | 'photo';
  notes?: string;
  /** foto opcional da refeição (registro na tabela photos, pose "Refeição") */
  photoId?: string | null;
}
export interface WaterLog extends Base { date: string; ml: number; time: string }
export interface GutLog extends Base {
  date: string;
  bloating: number; gas: number; pain: number; constipation: number; diarrhea: number;
  bowelMovements: number; bristol: number | null;
  foods: string[];
  symptomTime: string;
  sleepQuality: number | null; stress: number | null;
  notes: string;
}
export interface Fast extends Base { start: number; end: number | null; protocol: string; targetHours: number }
export interface BodyLog extends Base {
  date: string;
  period: 'manhã' | 'noite';
  weight: number | null; abdomen: number | null; waist: number | null; chest: number | null;
  arm: number | null; thigh: number | null; bodyFat: number | null; muscleMass: number | null;
  notes?: string;
}
export interface Photo extends Base { date: string; pose: string; dataUrl: string }
export interface Checkin extends Base {
  date: string;
  sleepHours: number | null; sleepQuality: number | null; energy: number | null;
  fatigue: number | null; soreness: number | null; stress: number | null;
  rhr: number | null; hrv: number | null;
}
export interface CustomSport extends Base { name: string; color: string }
export interface Tombstone { id: ID; table: string; deletedAt: number }
export interface Meta { key: string; value: unknown }
