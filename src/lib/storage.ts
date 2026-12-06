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

const LEGACY_STORAGE_KEY = 'tff_fl_engineer_state_v1';
export const STORAGE_KEY = 'tff_fl_engineer_state_v2';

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
  lastSyncedFileHash?: string | null;
  lastRawJson?: string | null;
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
  lastSyncedFileHash: null,
  lastRawJson: null,
};

/**
 * Computes a lightweight deterministic hash for change detection on `/data/weekly-data.json`.
 */
export function computeJsonHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function loadAppState(): PersistedAppState {
  if (typeof window === 'undefined') return DEFAULT_APP_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Migrate only the saved Gemini API key from v1 and purge legacy static seed data
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        try {
          const legacyParsed = JSON.parse(legacyRaw) as Partial<PersistedAppState>;
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
          if (typeof legacyParsed.apiKey === 'string' && legacyParsed.apiKey.trim()) {
            return {
              ...DEFAULT_APP_STATE,
              apiKey: legacyParsed.apiKey.trim(),
            };
          }
        } catch {
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }
      return DEFAULT_APP_STATE;
    }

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
