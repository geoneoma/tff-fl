export type Position = 'GK' | 'DEF' | 'MID' | 'FWD';

export type RiskMode = 'balanced' | 'aggressive' | 'all_in';

export type PlayerStatus = 'available' | 'doubtful' | 'injured' | 'suspended';

export type RiskTag = 'Banko' | 'Dengeli' | 'Differential' | 'Yüksek Risk';

export type Formation = '3-4-3' | '3-5-2' | '4-3-3' | '4-4-2' | '4-5-1' | '5-3-2' | '5-4-1';

export interface PlayerFixture {
  opponent: string;
  opponentShort: string;
  isHome: boolean;
  fdr: 1 | 2 | 3 | 4 | 5;
  opponentConcededLast5: number;
  opponentCardsLast5: number;
}

export interface Player {
  id: string;
  name: string;
  team: string;
  teamShort: string;
  position: Position;
  price: number;
  ownership: number;
  baseGoalsPer90: number;
  baseAssistsPer90: number;
  baseCleanSheetRate: number;
  baseSavesPer90: number;
  isPenaltyTaker: boolean;
  isSetPieceTaker: boolean;
  isAttackingDefender: boolean;
  status: PlayerStatus;
  statusNote?: string;
  ceilingRating: number;
  xPOverride?: number;
  customReasons?: string[];
  nextFixture: PlayerFixture;
}

export interface ScoredPlayer extends Player {
  xP: number;
  matchupScore: number;
  csProb: number;
  setPieceBonus: number;
  adjustedScore: number;
  riskTag: RiskTag;
  reasons: string[];
}

export interface SquadResult {
  starters: ScoredPlayer[];
  bench: ScoredPlayer[];
  formation: Formation;
  captainId: string;
  viceCaptainId: string;
  totalCost: number;
  remainingBudget: number;
  starterXP: number;
  captainBonusXP: number;
  totalProjectedXP: number;
  unlimitedBudget: boolean;
  riskMode: RiskMode;
  tacticName?: string;
  tacticSubtitle?: string;
  tacticSummary?: string;
  warnings?: string[];
  source?: 'imported' | 'optimized';
}

export type TacticalSquads = Record<RiskMode, SquadResult>;

export interface StandingsAnalysis {
  userRank: number;
  totalTeams: number;
  userPoints: number;
  leaderPoints: number;
  gapToLeader: number;
  nextRivalName: string;
  gapToNextRival: number;
  recommendedRiskMode: RiskMode;
  tacticalNote: string;
  analyzedAt: string;
  source: 'vision' | 'manual';
}

export interface CardInventory {
  tripleCaptainUsedGw: number | null;
  unlimitedBudgetUsedGw: number | null;
  secondHalfResetDone: boolean;
}

export interface TeamFixtureCell {
  gameweek: number;
  opponent: string;
  opponentShort: string;
  isHome: boolean;
  fdr: 1 | 2 | 3 | 4 | 5;
}

export interface TeamFixtureRow {
  team: string;
  teamShort: string;
  isBig4: boolean;
  fixtures: TeamFixtureCell[];
}

export interface WeeklyCardScore {
  gameweek: number;
  isPreReset: boolean;
  isResetWeek: boolean;
  big4ConvergenceScore: number;
  singleCaptainPeakScore: number;
  easyHomeBig4Teams: string[];
  topCaptainPick: string;
  summary: string;
}

export interface CardPlanRecommendation {
  tripleCaptainWeek: number | null;
  unlimitedBudgetWeek: number | null;
  headline: string;
  rationale: string;
  preResetWarning: string | null;
  weeklyScores: WeeklyCardScore[];
  matrixRows: TeamFixtureRow[];
}

export interface NostradamusMatch {
  id: string;
  homeTeam: string;
  awayTeam: string;
  kickoff: string;
  predictedScore: string;
  predictedResult: 'MS 1' | 'MS X' | 'MS 2';
  confidence: number;
  keyPick: string;
  reasoning: string;
  fdrHome: 1 | 2 | 3 | 4 | 5;
  fdrAway: 1 | 2 | 3 | 4 | 5;
}

export interface CaptainCandidate {
  playerName: string;
  team: string;
  position: Position;
  tier: 'Banko' | 'Dengeli' | 'Sürpriz';
  opponent: string;
  xP: number;
  x2Points: number;
  x3Points: number;
  ownership: number;
  rationale: string;
}

export interface InjuryReport {
  playerName: string;
  team: string;
  status: 'injured' | 'suspended' | 'doubtful';
  note: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface WeeklySyncData {
  gameweek: number;
  weekLabel: string;
  syncedAt: string;
  isLiveSynced: boolean;
  usedModel?: string;
  usedGrounding?: boolean;
  fallbackNote?: string;
  sources: GroundingSource[];
  matches: NostradamusMatch[];
  captainCandidates: CaptainCandidate[];
  injuries: InjuryReport[];
  fixtureRadarRows?: TeamFixtureRow[];
}

export interface ImportedPlayerOverride {
  id?: string;
  name: string;
  team?: string;
  teamShort?: string;
  position?: Position;
  price?: number;
  ownership?: number;
  xP?: number;
  status?: PlayerStatus;
  statusNote?: string;
  ceilingRating?: number;
  isPenaltyTaker?: boolean;
  isSetPieceTaker?: boolean;
  isAttackingDefender?: boolean;
  reasons?: string[];
  nextFixture?: Partial<PlayerFixture>;
}

export type ImportedCardPlanOverride = Partial<
  Pick<
    CardPlanRecommendation,
    'tripleCaptainWeek' | 'unlimitedBudgetWeek' | 'headline' | 'rationale' | 'preResetWarning'
  >
>;
