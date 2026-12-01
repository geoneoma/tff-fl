import {
  CaptainCandidate,
  InjuryReport,
  NostradamusMatch,
  Player,
  TeamFixtureRow,
  WeeklySyncData,
} from '@/types/fantasy';

export const CURRENT_GAMEWEEK = 1;
export const MID_SEASON_RESET_GW = 16;

/**
 * Varsayılan başlangıç havuzu boştur; oyuncular yalnızca JSON İçe Aktar
 * veya canlı veri senkronizasyonu ile yüklenir.
 */
export const SUPER_LIG_PLAYERS: Player[] = [];

export const DEFAULT_FIXTURE_RADAR_ROWS: TeamFixtureRow[] = [];

export const DEFAULT_NOSTRADAMUS_MATCHES: NostradamusMatch[] = [];

export const DEFAULT_CAPTAIN_CANDIDATES: CaptainCandidate[] = [];

export const DEFAULT_INJURIES: InjuryReport[] = [];

export const DEFAULT_WEEKLY_SYNC: WeeklySyncData = {
  gameweek: CURRENT_GAMEWEEK,
  weekLabel: 'Veri Bekleniyor · JSON İçe Aktar',
  syncedAt: 'Henüz yüklenmedi',
  isLiveSynced: false,
  sources: [],
  matches: DEFAULT_NOSTRADAMUS_MATCHES,
  captainCandidates: DEFAULT_CAPTAIN_CANDIDATES,
  injuries: DEFAULT_INJURIES,
  fixtureRadarRows: DEFAULT_FIXTURE_RADAR_ROWS,
};
