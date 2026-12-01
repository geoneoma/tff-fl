import { DEFAULT_WEEKLY_SYNC } from '@/data/superLigSeed';
import {
  CardInventory,
  ImportedCardPlanOverride,
  ImportedPlayerOverride,
  RiskMode,
  SquadResult,
  StandingsAnalysis,
  WeeklySyncData,
} from '@/types/fantasy';

export const STORAGE_KEY = 'tff_fl_engineer_state_v1';

export interface PersistedAppState {
  apiKey: string;
  riskMode: RiskMode;
  unlimitedBudget: boolean;
  includeDoubtful: boolean;
  standingsAnalysis: StandingsAnalysis | null;
  cardInventory: CardInventory;
  weeklySync: WeeklySyncData;
  lockedCaptainId: string | null;
  importedPlayerOverrides?: ImportedPlayerOverride[];
  importedSquads?: Partial<Record<RiskMode, SquadResult>>;
  importedCardPlan?: ImportedCardPlanOverride | null;
}

export const DEFAULT_APP_STATE: PersistedAppState = {
  apiKey: '',
  riskMode: 'balanced',
  unlimitedBudget: false,
  includeDoubtful: false,
  standingsAnalysis: null,
  cardInventory: {
    tripleCaptainUsedGw: null,
    unlimitedBudgetUsedGw: null,
    secondHalfResetDone: false,
  },
  weeklySync: DEFAULT_WEEKLY_SYNC,
  lockedCaptainId: null,
  importedPlayerOverrides: [],
  importedSquads: undefined,
  importedCardPlan: null,
};

export function loadAppState(): PersistedAppState {
  if (typeof window === 'undefined') return DEFAULT_APP_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    return {
      ...DEFAULT_APP_STATE,
      ...parsed,
      cardInventory: {
        ...DEFAULT_APP_STATE.cardInventory,
        ...(parsed.cardInventory ?? {}),
      },
      weeklySync: parsed.weeklySync ?? DEFAULT_APP_STATE.weeklySync,
    };
  } catch {
    return DEFAULT_APP_STATE;
  }
}

export function saveAppState(state: PersistedAppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures gracefully
  }
}
