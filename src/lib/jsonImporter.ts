import { isBlacklistedTeam } from '@/lib/blacklist';
import { SAMPLE_DEEP_RESEARCH_JSON } from '@/lib/deepResearchPrompt';
import { extractJsonFromText } from '@/lib/geminiSchemas';
import { MAX_PLAYERS_PER_CLUB, STANDARD_BUDGET_LIMIT, TACTIC_DEFAULTS } from '@/lib/optimizer';
import { inferDefaultOwnership, normalizeFoldedName } from '@/lib/playerPool';
import { scorePlayer } from '@/lib/scoring';
import { PersistedAppState } from '@/lib/storage';
import {
  CaptainCandidate,
  CardInventory,
  Formation,
  ImportedCardPlanOverride,
  ImportedPlayerOverride,
  InjuryReport,
  NostradamusMatch,
  Player,
  PlayerFixture,
  PlayerStatus,
  Position,
  RiskMode,
  ScoredPlayer,
  SquadResult,
  StandingsAnalysis,
  TeamFixtureCell,
  TeamFixtureRow,
} from '@/types/fantasy';

const BIG4_TEAMS = new Set(['galatasaray', 'fenerbahce', 'besiktas', 'trabzonspor']);

const VALID_FORMATIONS = new Set<Formation>([
  '3-4-3',
  '3-5-2',
  '4-3-3',
  '4-4-2',
  '4-5-1',
  '5-3-2',
  '5-4-1',
]);

export const SAMPLE_IMPORT_JSON = SAMPLE_DEEP_RESEARCH_JSON;

type UnknownRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickProp(obj: UnknownRecord, keys: string[]): unknown {
  for (const key of keys) {
    if (key in obj && obj[key] !== undefined) {
      return obj[key];
    }
  }
  return undefined;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampFdr(value: unknown, fallback: 1 | 2 | 3 | 4 | 5 = 3): 1 | 2 | 3 | 4 | 5 {
  const num = asNumber(value);
  if (num === undefined) return fallback;
  const rounded = clamp(Math.round(num), 1, 5);
  return rounded as 1 | 2 | 3 | 4 | 5;
}

function normalizePosition(value: unknown): Position | undefined {
  const folded = normalizeFoldedName(asString(value)).toUpperCase();
  if (folded === 'GK' || folded === 'KL' || folded === 'KALECI') return 'GK';
  if (folded === 'DEF' || folded === 'DF' || folded === 'DEFANS' || folded === 'SAVUNMA') {
    return 'DEF';
  }
  if (
    folded === 'MID' ||
    folded === 'OS' ||
    folded === 'MF' ||
    folded === 'ORTA SAHA' ||
    folded === 'ORTASAHA'
  ) {
    return 'MID';
  }
  if (
    folded === 'FWD' ||
    folded === 'FV' ||
    folded === 'FW' ||
    folded === 'ST' ||
    folded === 'FORVET' ||
    folded === 'SANTRAFOR'
  ) {
    return 'FWD';
  }
  return undefined;
}

function normalizeStatus(value: unknown, fallback: PlayerStatus = 'available'): PlayerStatus {
  const raw = normalizeFoldedName(asString(value));
  if (raw === 'injured' || raw === 'sakat') return 'injured';
  if (raw === 'suspended' || raw === 'cezali') return 'suspended';
  if (raw === 'doubtful' || raw === 'supheli') return 'doubtful';
  if (raw === 'available' || raw === 'hazir') return 'available';
  return fallback;
}

function normalizeTier(value: unknown, index: number): CaptainCandidate['tier'] {
  const raw = normalizeFoldedName(asString(value));
  if (raw === 'banko') return 'Banko';
  if (raw === 'dengeli') return 'Dengeli';
  if (raw === 'surpriz' || raw === 'differential') return 'Sürpriz';
  return index === 0 ? 'Banko' : index === 1 ? 'Dengeli' : 'Sürpriz';
}

function parseFixtureString(raw: string): Partial<PlayerFixture> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const venueMatch = trimmed.match(/\(([EDAHea])\)\s*$/);
  const venueChar = venueMatch?.[1]?.toUpperCase();
  const isHome = venueChar === 'E' || venueChar === 'H' ? true : venueChar === 'D' || venueChar === 'A' ? false : undefined;
  const opponent = trimmed.replace(/\s*\([EDAHea]\)\s*$/, '').trim();
  if (!opponent || isBlacklistedTeam(opponent)) return undefined;

  return {
    opponent,
    opponentShort: opponent.slice(0, 3).toUpperCase(),
    ...(isHome !== undefined ? { isHome } : {}),
  };
}

function extractNextFixtureOverride(item: UnknownRecord): Partial<PlayerFixture> | undefined {
  const rawNext = pickProp(item, ['nextFixture', 'fixture']);
  let fixture: Partial<PlayerFixture> | undefined;

  if (typeof rawNext === 'string') {
    fixture = parseFixtureString(rawNext);
  } else if (isPlainObject(rawNext)) {
    const opponent = asString(pickProp(rawNext, ['opponent', 'rakip']));
    if (!opponent || !isBlacklistedTeam(opponent)) {
      const homeFlag =
        typeof rawNext.isHome === 'boolean'
          ? rawNext.isHome
          : typeof rawNext.home === 'boolean'
            ? rawNext.home
            : undefined;
      fixture = {
        ...(opponent ? { opponent } : {}),
        ...(asString(rawNext.opponentShort)
          ? { opponentShort: asString(rawNext.opponentShort) }
          : opponent
            ? { opponentShort: opponent.slice(0, 3).toUpperCase() }
            : {}),
        ...(homeFlag !== undefined ? { isHome: homeFlag } : {}),
        ...(asNumber(rawNext.fdr) !== undefined ? { fdr: clampFdr(rawNext.fdr, 3) } : {}),
        ...(asNumber(rawNext.opponentConcededLast5) !== undefined
          ? { opponentConcededLast5: asNumber(rawNext.opponentConcededLast5) }
          : {}),
        ...(asNumber(rawNext.opponentCardsLast5) !== undefined
          ? { opponentCardsLast5: asNumber(rawNext.opponentCardsLast5) }
          : {}),
      };
    }
  }

  // Also check top-level opponent / fdr / isHome on the player item itself
  const flatOpponent = asString(pickProp(item, ['opponent', 'rakip']));
  const flatFdr = asNumber(item.fdr);
  const flatIsHome =
    typeof item.isHome === 'boolean'
      ? item.isHome
      : typeof item.home === 'boolean'
        ? item.home
        : undefined;

  if (flatOpponent && !isBlacklistedTeam(flatOpponent)) {
    const parsedFlat = parseFixtureString(flatOpponent);
    fixture = {
      ...(parsedFlat ?? { opponent: flatOpponent, opponentShort: flatOpponent.slice(0, 3).toUpperCase() }),
      ...(fixture ?? {}),
    };
  }
  if (flatFdr !== undefined) {
    fixture = { ...(fixture ?? {}), fdr: clampFdr(flatFdr, 3) };
  }
  if (flatIsHome !== undefined) {
    fixture = { ...(fixture ?? {}), isHome: flatIsHome };
  }

  return fixture && Object.keys(fixture).length > 0 ? fixture : undefined;
}

function normalizeCaptains(raw: unknown): CaptainCandidate[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CaptainCandidate[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const playerName = asString(pickProp(item, ['playerName', 'name', 'oyuncu']));
    const team = asString(pickProp(item, ['team', 'club', 'takim']));
    if (!playerName || !team || isBlacklistedTeam(team)) continue;

    const xP = round1(asNumber(pickProp(item, ['xP', 'xp', 'expectedPoints', 'projectedPoints'])) ?? 6.5);
    const x2Points = round1(asNumber(pickProp(item, ['x2Points', 'x2'])) ?? xP * 2);
    const x3Points = round1(asNumber(pickProp(item, ['x3Points', 'x3'])) ?? xP * 3);

    out.push({
      playerName,
      team,
      position: normalizePosition(pickProp(item, ['position', 'pos', 'mevki', 'role'])) ?? 'FWD',
      tier: normalizeTier(pickProp(item, ['tier', 'risk']), i),
      opponent: asString(pickProp(item, ['opponent', 'rakip']), 'Rakip'),
      xP,
      x2Points,
      x3Points,
      ownership: round1(clamp(asNumber(pickProp(item, ['ownership', 'sahiplik'])) ?? 25, 0, 100)),
      rationale: asString(
        pickProp(item, ['rationale', 'reason', 'gerekce', 'note']),
        'JSON ile içe aktarılan kaptan adayı.'
      ),
    });
  }

  return out;
}

function normalizeInjuries(raw: unknown): InjuryReport[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: InjuryReport[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const playerName = asString(pickProp(item, ['playerName', 'name', 'oyuncu']));
    const team = asString(pickProp(item, ['team', 'club', 'takim']));
    if (!playerName || !team || isBlacklistedTeam(team)) continue;

    const st = normalizeStatus(pickProp(item, ['status', 'durum']), 'doubtful');
    const injuryStatus: InjuryReport['status'] =
      st === 'injured' || st === 'suspended' || st === 'doubtful' ? st : 'doubtful';

    out.push({
      playerName,
      team,
      status: injuryStatus,
      note: asString(pickProp(item, ['note', 'reason', 'aciklama']), 'Durumu takip ediliyor'),
    });
  }

  return out;
}

function parseScoreTuple(score: string): [number, number] | null {
  const m = score.match(/(\d+)\s*[-:]\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

function parseConfidence(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const scaled = value > 0 && value <= 1 ? value * 100 : value;
    return Math.round(clamp(scaled, 30, 99));
  }
  if (typeof value === 'string') {
    const cleaned = value.replace('%', '').trim().replace(',', '.');
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      const scaled = num > 0 && num <= 1 ? num * 100 : num;
      return Math.round(clamp(scaled, 30, 99));
    }
  }
  return 65;
}

function inferFdrFromPrediction(
  result: NostradamusMatch['predictedResult'],
  scoreTuple: [number, number] | null,
  confidence: number
): { home: 1 | 2 | 3 | 4 | 5; away: 1 | 2 | 3 | 4 | 5 } {
  const diff = scoreTuple ? Math.abs(scoreTuple[0] - scoreTuple[1]) : 1;
  if (result === 'MS 1') {
    const strong = confidence >= 75 || diff >= 2;
    return { home: strong ? 1 : 2, away: strong ? 5 : 4 };
  }
  if (result === 'MS 2') {
    const strong = confidence >= 75 || diff >= 2;
    return { home: strong ? 5 : 4, away: strong ? 1 : 2 };
  }
  return { home: 3, away: 3 };
}

function normalizeMatches(raw: unknown): NostradamusMatch[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: NostradamusMatch[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const homeTeam = asString(pickProp(item, ['homeTeam', 'home', 'evSahibi', 'ev']));
    const awayTeam = asString(pickProp(item, ['awayTeam', 'away', 'deplasman', 'dep']));
    if (!homeTeam || !awayTeam || isBlacklistedTeam(homeTeam) || isBlacklistedTeam(awayTeam)) {
      continue;
    }

    const predictedScore = asString(
      pickProp(item, ['predictedScore', 'score', 'skor', 'tahminiSkor']),
      '1 - 0'
    );
    const scoreTuple = parseScoreTuple(predictedScore);

    const rawResult = asString(
      pickProp(item, ['predictedResult', 'result', 'tahmin', 'sonuc'])
    ).toUpperCase();
    let predictedResult: NostradamusMatch['predictedResult'];
    if (rawResult === 'MS 1' || rawResult === '1' || rawResult === 'MS1') {
      predictedResult = 'MS 1';
    } else if (
      rawResult === 'MS X' ||
      rawResult === 'X' ||
      rawResult === '0' ||
      rawResult === 'MSX' ||
      rawResult === 'BERABERLIK'
    ) {
      predictedResult = 'MS X';
    } else if (rawResult === 'MS 2' || rawResult === '2' || rawResult === 'MS2') {
      predictedResult = 'MS 2';
    } else if (scoreTuple) {
      predictedResult =
        scoreTuple[0] > scoreTuple[1]
          ? 'MS 1'
          : scoreTuple[0] < scoreTuple[1]
            ? 'MS 2'
            : 'MS X';
    } else {
      predictedResult = 'MS 1';
    }

    const confidence = parseConfidence(pickProp(item, ['confidence', 'guven', 'guvenOrani']));
    const inferredFdr = inferFdrFromPrediction(predictedResult, scoreTuple, confidence);

    out.push({
      id: asString(item.id, `json-m-${i + 1}`),
      homeTeam,
      awayTeam,
      kickoff: asString(pickProp(item, ['kickoff', 'time', 'tarih', 'saat']), 'Hafta Sonu'),
      predictedScore,
      predictedResult,
      confidence,
      keyPick: asString(
        pickProp(item, ['keyPick', 'pick', 'oneri', 'fantasyPick']),
        predictedResult
      ),
      reasoning: asString(
        pickProp(item, ['reasoning', 'rationale', 'gerekce', 'analiz', 'yorum']),
        'JSON içe aktarma tahmini.'
      ),
      fdrHome: clampFdr(pickProp(item, ['fdrHome', 'homeFdr']), inferredFdr.home),
      fdrAway: clampFdr(pickProp(item, ['fdrAway', 'awayFdr']), inferredFdr.away),
    });
  }

  return out;
}

function normalizeFixtureRadarRows(raw: unknown): TeamFixtureRow[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TeamFixtureRow[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const team = asString(pickProp(item, ['team', 'club', 'takim']));
    if (!team || isBlacklistedTeam(team)) continue;

    const teamShort = asString(
      pickProp(item, ['teamShort', 'short']),
      team.slice(0, 3).toUpperCase()
    );
    const rawFixtures = pickProp(item, ['fixtures', 'maclar']);
    if (!Array.isArray(rawFixtures)) continue;

    const fixtures: TeamFixtureCell[] = [];
    for (const f of rawFixtures) {
      if (!isPlainObject(f)) continue;
      const gw = asNumber(pickProp(f, ['gameweek', 'gw', 'hafta']));
      const opponent = asString(pickProp(f, ['opponent', 'rakip']));
      if (gw === undefined || !opponent || isBlacklistedTeam(opponent)) continue;

      fixtures.push({
        gameweek: Math.round(gw),
        opponent,
        opponentShort: asString(
          pickProp(f, ['opponentShort', 'short']),
          opponent.slice(0, 3).toUpperCase()
        ),
        isHome: typeof f.isHome === 'boolean' ? f.isHome : Boolean(f.home),
        fdr: clampFdr(f.fdr, 3),
      });
    }

    if (fixtures.length === 0) continue;
    const isBig4 =
      typeof item.isBig4 === 'boolean' ? item.isBig4 : BIG4_TEAMS.has(normalizeFoldedName(team));

    out.push({
      team,
      teamShort,
      isBig4,
      fixtures,
    });
  }

  return out;
}

function normalizePlayerOverrides(raw: unknown): ImportedPlayerOverride[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ImportedPlayerOverride[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const name = asString(pickProp(item, ['name', 'playerName', 'oyuncu']));
    const id = asString(item.id);
    const team = asString(pickProp(item, ['team', 'club', 'takim']));
    if ((!name && !id) || (team && isBlacklistedTeam(team))) continue;

    const nextFixture = extractNextFixtureOverride(item);
    const rawStatus = pickProp(item, ['status', 'durum']);
    const pos = normalizePosition(pickProp(item, ['position', 'pos', 'mevki', 'role']));
    const price = asNumber(pickProp(item, ['price', 'cost', 'fiyat', 'value']));
    const ownership = asNumber(pickProp(item, ['ownership', 'sahiplik']));
    const xP = asNumber(pickProp(item, ['xP', 'xp', 'expectedPoints', 'projectedPoints']));

    const rawReasons = pickProp(item, ['reasons', 'gerekceler', 'nedenler']);
    const reasons = Array.isArray(rawReasons)
      ? rawReasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 3)
      : undefined;

    out.push({
      ...(id ? { id } : {}),
      name: name || id,
      ...(team ? { team } : {}),
      ...(asString(pickProp(item, ['teamShort', 'short']))
        ? { teamShort: asString(pickProp(item, ['teamShort', 'short'])) }
        : {}),
      ...(pos !== undefined ? { position: pos } : {}),
      ...(price !== undefined ? { price: round1(price) } : {}),
      ...(ownership !== undefined ? { ownership: round1(clamp(ownership, 0, 100)) } : {}),
      ...(xP !== undefined ? { xP: round2(xP) } : {}),
      ...(rawStatus !== undefined ? { status: normalizeStatus(rawStatus) } : {}),
      ...(asString(pickProp(item, ['statusNote', 'note']))
        ? { statusNote: asString(pickProp(item, ['statusNote', 'note'])) }
        : {}),
      ...(asNumber(item.ceilingRating) !== undefined
        ? { ceilingRating: asNumber(item.ceilingRating) }
        : {}),
      ...(typeof item.isPenaltyTaker === 'boolean' ? { isPenaltyTaker: item.isPenaltyTaker } : {}),
      ...(typeof item.isSetPieceTaker === 'boolean' ? { isSetPieceTaker: item.isSetPieceTaker } : {}),
      ...(typeof item.isAttackingDefender === 'boolean'
        ? { isAttackingDefender: item.isAttackingDefender }
        : {}),
      ...(reasons && reasons.length > 0 ? { reasons } : {}),
      ...(nextFixture ? { nextFixture } : {}),
    });
  }

  return out;
}

type MatchLookupMap = Map<
  string,
  { opponent: string; opponentShort: string; isHome: boolean; fdr: 1 | 2 | 3 | 4 | 5 }
>;

function buildMatchLookupMap(matches: NostradamusMatch[]): MatchLookupMap {
  const map: MatchLookupMap = new Map();
  for (const m of matches) {
    map.set(normalizeFoldedName(m.homeTeam), {
      opponent: m.awayTeam,
      opponentShort: m.awayTeam.slice(0, 3).toUpperCase(),
      isHome: true,
      fdr: m.fdrHome,
    });
    map.set(normalizeFoldedName(m.awayTeam), {
      opponent: m.homeTeam,
      opponentShort: m.homeTeam.slice(0, 3).toUpperCase(),
      isHome: false,
      fdr: m.fdrAway,
    });
  }
  return map;
}

function hydrateImportedPlayer(
  raw: unknown,
  riskMode: RiskMode,
  fallbackIndex: number,
  matchLookup?: MatchLookupMap
): ScoredPlayer | null {
  if (!isPlainObject(raw)) return null;
  const id = asString(raw.id);
  const name = asString(pickProp(raw, ['name', 'playerName', 'oyuncu']));
  const team = asString(pickProp(raw, ['team', 'club', 'takim']));
  if (!name || !team || isBlacklistedTeam(team)) return null;

  const xPOverride = asNumber(pickProp(raw, ['xP', 'xp', 'expectedPoints', 'projectedPoints']));
  const parsedNext = extractNextFixtureOverride(raw);
  const matchFixture = matchLookup?.get(normalizeFoldedName(team));
  const pos = normalizePosition(pickProp(raw, ['position', 'pos', 'mevki', 'role'])) ?? 'MID';
  const price = round1(asNumber(pickProp(raw, ['price', 'cost', 'fiyat', 'value'])) ?? 5.5);
  const explicitOwnership = asNumber(pickProp(raw, ['ownership', 'sahiplik']));
  const ownership = round1(
    clamp(explicitOwnership ?? inferDefaultOwnership(team, price, xPOverride), 0, 100)
  );
  const customReasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 3)
    : undefined;

  const basePlayer: Player = {
    id: id || `json-p-${fallbackIndex}`,
    name,
    team,
    teamShort: asString(pickProp(raw, ['teamShort', 'short']), team.slice(0, 3).toUpperCase()),
    position: pos,
    price,
    ownership,
    baseGoalsPer90: pos === 'FWD' ? 0.45 : pos === 'MID' ? 0.3 : 0.08,
    baseAssistsPer90: pos === 'MID' ? 0.35 : 0.15,
    baseCleanSheetRate: pos === 'GK' || pos === 'DEF' ? 0.38 : 0.2,
    baseSavesPer90: pos === 'GK' ? 3.5 : 0,
    isPenaltyTaker: typeof raw.isPenaltyTaker === 'boolean' ? raw.isPenaltyTaker : false,
    isSetPieceTaker: typeof raw.isSetPieceTaker === 'boolean' ? raw.isSetPieceTaker : false,
    isAttackingDefender:
      typeof raw.isAttackingDefender === 'boolean' ? raw.isAttackingDefender : pos === 'DEF',
    status: normalizeStatus(pickProp(raw, ['status', 'durum']), 'available'),
    statusNote: asString(pickProp(raw, ['statusNote', 'note'])) || undefined,
    ceilingRating: asNumber(raw.ceilingRating) ?? (xPOverride !== undefined && xPOverride >= 8 ? 88 : 78),
    ...(xPOverride !== undefined ? { xPOverride } : {}),
    ...(customReasons && customReasons.length > 0 ? { customReasons } : {}),
    nextFixture: {
      opponent: parsedNext?.opponent ?? matchFixture?.opponent ?? 'Rakip',
      opponentShort:
        parsedNext?.opponentShort ??
        (parsedNext?.opponent
          ? parsedNext.opponent.slice(0, 3).toUpperCase()
          : matchFixture?.opponentShort ?? 'RKP'),
      isHome: parsedNext?.isHome ?? matchFixture?.isHome ?? true,
      fdr: clampFdr(parsedNext?.fdr ?? matchFixture?.fdr, 3),
      opponentConcededLast5: parsedNext?.opponentConcededLast5 ?? 6,
      opponentCardsLast5: parsedNext?.opponentCardsLast5 ?? 10,
    },
  };

  return scorePlayer(basePlayer, riskMode);
}

function inferFormation(starters: ScoredPlayer[], rawFormation: unknown): Formation {
  const candidate = asString(rawFormation) as Formation;
  if (VALID_FORMATIONS.has(candidate)) return candidate;
  const def = starters.filter((p) => p.position === 'DEF').length;
  const mid = starters.filter((p) => p.position === 'MID').length;
  const fwd = starters.filter((p) => p.position === 'FWD').length;
  const inferred = `${def}-${mid}-${fwd}` as Formation;
  return VALID_FORMATIONS.has(inferred) ? inferred : '4-4-2';
}

function collectSquadWarnings(squad: SquadResult): string[] {
  const warnings: string[] = [];
  const allPlayers = [...squad.starters, ...squad.bench];
  const clubCounts = new Map<string, number>();

  for (const p of allPlayers) {
    const clubKey = normalizeFoldedName(p.team);
    clubCounts.set(clubKey, (clubCounts.get(clubKey) ?? 0) + 1);
  }

  for (const [club, count] of clubCounts) {
    if (count > MAX_PLAYERS_PER_CLUB) {
      warnings.push(`${club.toUpperCase()} kulübünden ${count} oyuncu var (standart sınır 3).`);
    }
  }

  if (!squad.unlimitedBudget && squad.totalCost > STANDARD_BUDGET_LIMIT) {
    warnings.push(
      `Toplam maliyet (${squad.totalCost.toFixed(1)}M) 100.0M bütçe sınırını aşıyor.`
    );
  }

  return warnings;
}

function normalizeImportedSquad(
  raw: unknown,
  riskMode: RiskMode,
  matchLookup?: MatchLookupMap
): SquadResult | undefined {
  if (!isPlainObject(raw)) return undefined;
  const rawStarters = pickProp(raw, ['starters', 'ilk11', 'startingXI', 'players', 'lineup']);
  if (!Array.isArray(rawStarters) || rawStarters.length === 0) return undefined;

  const starters = rawStarters
    .map((p, idx) => hydrateImportedPlayer(p, riskMode, idx, matchLookup))
    .filter((p): p is ScoredPlayer => p !== null);
  if (starters.length !== 11) return undefined;

  const rawBench = pickProp(raw, ['bench', 'yedekler', 'substitutes']);
  const bench = Array.isArray(rawBench)
    ? rawBench
        .map((p, idx) => hydrateImportedPlayer(p, riskMode, 100 + idx, matchLookup))
        .filter((p): p is ScoredPlayer => p !== null)
        .slice(0, 4)
    : [];

  const sortedByXp = [...starters].sort((a, b) => b.xP - a.xP);
  const rawCapId = asString(pickProp(raw, ['captainId', 'captain', 'kaptan']));
  const captain =
    starters.find(
      (p) =>
        p.id === rawCapId || normalizeFoldedName(p.name) === normalizeFoldedName(rawCapId)
    ) ?? sortedByXp[0];

  const rawViceId = asString(pickProp(raw, ['viceCaptainId', 'viceCaptain', 'ikinciKaptan']));
  const vice =
    starters.find(
      (p) =>
        p.id !== captain.id &&
        (p.id === rawViceId || normalizeFoldedName(p.name) === normalizeFoldedName(rawViceId))
    ) ??
    sortedByXp.find((p) => p.id !== captain.id) ??
    captain;

  const starterXP = round2(starters.reduce((sum, p) => sum + p.xP, 0));
  const captainBonusXP = round2(captain.xP);
  const totalProjectedXP = round2(starterXP + captainBonusXP);
  const totalCost = round1([...starters, ...bench].reduce((sum, p) => sum + p.price, 0));
  const unlimitedBudget = Boolean(raw.unlimitedBudget);
  const defaults = TACTIC_DEFAULTS[riskMode];

  const built: SquadResult = {
    starters,
    bench,
    formation: inferFormation(starters, pickProp(raw, ['formation', 'dizilis', 'formasyon'])),
    captainId: captain.id,
    viceCaptainId: vice.id,
    totalCost,
    remainingBudget: unlimitedBudget ? 0 : round1(Math.max(0, STANDARD_BUDGET_LIMIT - totalCost)),
    starterXP,
    captainBonusXP,
    totalProjectedXP,
    unlimitedBudget,
    riskMode,
    tacticName: asString(pickProp(raw, ['name', 'title', 'tacticName', 'taktikAdi']), defaults.name),
    tacticSubtitle: asString(pickProp(raw, ['subtitle', 'etiket', 'tag']), defaults.subtitle),
    tacticSummary: asString(
      pickProp(raw, ['summary', 'description', 'aciklama', 'taktikNotu']),
      defaults.defaultSummary
    ),
    source: 'imported',
  };

  const warnings = collectSquadWarnings(built);
  if (warnings.length > 0) {
    built.warnings = warnings;
  }

  return built;
}

function extractOverridesFromSquads(raw: unknown): ImportedPlayerOverride[] {
  const collected: unknown[] = [];

  if (Array.isArray(raw)) {
    for (const val of raw) {
      if (!isPlainObject(val)) continue;
      const starters = pickProp(val, ['starters', 'ilk11', 'startingXI', 'players', 'lineup']);
      const bench = pickProp(val, ['bench', 'yedekler', 'substitutes']);
      if (Array.isArray(starters)) collected.push(...starters);
      if (Array.isArray(bench)) collected.push(...bench);
    }
    return normalizePlayerOverrides(collected) ?? [];
  }

  if (!isPlainObject(raw)) return [];

  for (const val of Object.values(raw)) {
    if (!isPlainObject(val)) continue;
    const starters = pickProp(val, ['starters', 'ilk11', 'startingXI', 'players', 'lineup']);
    const bench = pickProp(val, ['bench', 'yedekler', 'substitutes']);
    if (Array.isArray(starters)) collected.push(...starters);
    if (Array.isArray(bench)) collected.push(...bench);
  }

  return normalizePlayerOverrides(collected) ?? [];
}

function normalizeRiskMode(value: unknown): RiskMode | undefined {
  const raw = normalizeFoldedName(asString(value));
  if (raw === 'balanced' || raw === 'dengeli' || raw === 'banko') return 'balanced';
  if (
    raw === 'aggressive' ||
    raw === 'agresif' ||
    raw === 'hucum' ||
    raw === 'ofansif' ||
    raw === 'agresiftirmanis'
  ) {
    return 'aggressive';
  }
  if (
    raw === 'all_in' ||
    raw === 'all-in' ||
    raw === 'allin' ||
    raw === 'surpriz' ||
    raw === 'differential' ||
    raw === 'kumar'
  ) {
    return 'all_in';
  }
  return undefined;
}

function normalizeSquadsMap(
  raw: unknown,
  matchLookup?: MatchLookupMap
): Partial<Record<RiskMode, SquadResult>> | undefined {
  const result: Partial<Record<RiskMode, SquadResult>> = {};

  if (Array.isArray(raw)) {
    const defaultOrder: RiskMode[] = ['balanced', 'aggressive', 'all_in'];
    for (let i = 0; i < raw.length && i < 3; i++) {
      const item = raw[i];
      if (!isPlainObject(item)) continue;
      const explicitMode = normalizeRiskMode(
        pickProp(item, ['id', 'mode', 'key', 'type', 'riskMode', 'tactic'])
      );
      const mode = explicitMode ?? defaultOrder[i];
      if (result[mode]) continue;
      const normalized = normalizeImportedSquad(item, mode, matchLookup);
      if (normalized) {
        result[mode] = normalized;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  if (!isPlainObject(raw)) return undefined;

  const modeMapping: Array<{ mode: RiskMode; keys: string[] }> = [
    { mode: 'balanced', keys: ['balanced', 'dengeli', 'banko'] },
    {
      mode: 'aggressive',
      keys: ['aggressive', 'agresif', 'agresifTirmanis', 'hucum', 'ofansif'],
    },
    {
      mode: 'all_in',
      keys: ['all_in', 'allIn', 'all-in', 'surpriz', 'differential', 'kumar'],
    },
  ];

  for (const entry of modeMapping) {
    const candidate = pickProp(raw, entry.keys);
    const normalized = normalizeImportedSquad(candidate, entry.mode, matchLookup);
    if (normalized) {
      result[entry.mode] = normalized;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeZeroCashText(text: string): string {
  return text.replace(/199\s*TL/gi, '0 TL').replace(/Satın\s*Al/gi, 'Ücretsiz Hak');
}

function normalizeCardPlanOverride(raw: unknown): ImportedCardPlanOverride | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: ImportedCardPlanOverride = {};

  const tc = asNumber(pickProp(raw, ['tripleCaptainWeek', 'x3Week']));
  if (tc !== undefined) out.tripleCaptainWeek = Math.round(tc);

  const unl = asNumber(pickProp(raw, ['unlimitedBudgetWeek', 'unlimitedWeek']));
  if (unl !== undefined) out.unlimitedBudgetWeek = Math.round(unl);

  const headline = asString(pickProp(raw, ['headline', 'baslik']));
  if (headline) out.headline = sanitizeZeroCashText(headline);

  const rationale = asString(pickProp(raw, ['rationale', 'ozet', 'aciklama']));
  if (rationale) out.rationale = sanitizeZeroCashText(rationale);

  const preResetWarning = asString(pickProp(raw, ['preResetWarning', 'uyari']));
  if (preResetWarning) out.preResetWarning = sanitizeZeroCashText(preResetWarning);

  return Object.keys(out).length > 0 ? out : undefined;
}

function deriveCaptainsFromSquads(
  squadsMap: Partial<Record<RiskMode, SquadResult>> | undefined,
  playerOverrides: ImportedPlayerOverride[]
): CaptainCandidate[] {
  const out: CaptainCandidate[] = [];
  const seen = new Set<string>();

  const modeMeta: Array<{ mode: RiskMode; tier: CaptainCandidate['tier'] }> = [
    { mode: 'balanced', tier: 'Banko' },
    { mode: 'aggressive', tier: 'Dengeli' },
    { mode: 'all_in', tier: 'Sürpriz' },
  ];

  if (squadsMap) {
    for (const { mode, tier } of modeMeta) {
      const sq = squadsMap[mode];
      if (!sq) continue;
      const cap = sq.starters.find((p) => p.id === sq.captainId) ?? sq.starters[0];
      if (!cap) continue;
      const key = normalizeFoldedName(cap.name);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        playerName: cap.name,
        team: cap.team,
        position: cap.position,
        tier,
        opponent: `${cap.nextFixture.opponent} (${cap.nextFixture.isHome ? 'E' : 'D'})`,
        xP: round1(cap.xP),
        x2Points: round1(cap.xP * 2),
        x3Points: round1(cap.xP * 3),
        ownership: cap.ownership,
        rationale:
          cap.reasons[0] ?? `${sq.tacticName ?? tier} taktiğinin öne çıkan kaptan tercihi.`,
      });
    }
  }

  if (out.length < 3 && playerOverrides.length > 0) {
    const sorted = [...playerOverrides]
      .filter((p) => p.xP !== undefined)
      .sort((a, b) => (b.xP ?? 0) - (a.xP ?? 0));
    const tiers: CaptainCandidate['tier'][] = ['Banko', 'Dengeli', 'Sürpriz'];
    for (const ov of sorted) {
      if (out.length >= 3) break;
      const key = normalizeFoldedName(ov.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const xP = round1(ov.xP ?? 6.5);
      const opp = ov.nextFixture?.opponent ?? 'Rakip';
      const venue = ov.nextFixture?.isHome === false ? 'D' : 'E';
      out.push({
        playerName: ov.name,
        team: ov.team ?? 'Süper Lig',
        position: ov.position ?? 'FWD',
        tier: tiers[out.length] ?? 'Dengeli',
        opponent: `${opp} (${venue})`,
        xP,
        x2Points: round1(xP * 2),
        x3Points: round1(xP * 3),
        ownership: ov.ownership ?? 30,
        rationale: ov.reasons?.[0] ?? 'Yüksek xP beklentisiyle öne çıkan kaptan adayı.',
      });
    }
  }

  return out;
}

export interface JsonPreviewSummary {
  gameweek?: number;
  matchCount: number;
  tacticCount: number;
  playerCount: number;
  injuryCount: number;
}

export function previewImportedJson(
  rawText: string
): { ok: true; summary: JsonPreviewSummary } | { ok: false; error: string } {
  try {
    const parsed = extractJsonFromText(rawText);
    if (!isPlainObject(parsed)) {
      return { ok: false, error: 'Geçerli bir JSON nesnesi ({ ... }) bulunamadı.' };
    }

    const rawGw = asNumber(pickProp(parsed, ['gameweek', 'week', 'hafta']));
    const gameweek =
      rawGw !== undefined && rawGw >= 1 && rawGw <= 38 ? Math.round(rawGw) : undefined;

    const matches =
      normalizeMatches(
        pickProp(parsed, [
          'matches',
          'fixtures',
          'fixturePredictions',
          'haftalikFikstur',
          'fikstur',
          'nostradamusMatches',
          'maclar',
          'tahminler',
        ])
      ) ?? [];
    const matchLookup = buildMatchLookupMap(matches);

    const injuries =
      normalizeInjuries(
        pickProp(parsed, ['injuries', 'injuryRadar', 'sakatCezali', 'sakatlar'])
      ) ?? [];

    const playerUpdates =
      normalizePlayerOverrides(
        pickProp(parsed, ['playerUpdates', 'playerOverrides', 'players', 'oyuncular'])
      ) ?? [];

    const rawSquadsInput = pickProp(parsed, [
      'tactics',
      'squads',
      'taktikler',
      'kadrolar',
      'ilk11ler',
      'haftaninKadrosu',
      'lineups',
    ]);
    const squadsMap = normalizeSquadsMap(rawSquadsInput, matchLookup);
    const tacticCount = squadsMap ? Object.keys(squadsMap).length : 0;

    if (
      gameweek === undefined &&
      matches.length === 0 &&
      tacticCount === 0 &&
      playerUpdates.length === 0 &&
      injuries.length === 0
    ) {
      return {
        ok: false,
        error:
          'JSON içinde tanınan bir alan yok (matches, players, tactics/squads, injuries bekleniyor).',
      };
    }

    return {
      ok: true,
      summary: {
        ...(gameweek !== undefined ? { gameweek } : {}),
        matchCount: matches.length,
        tacticCount,
        playerCount: playerUpdates.length,
        injuryCount: injuries.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'JSON ayrıştırılamadı.',
    };
  }
}

function mergePlayerOverrides(
  prevOverrides: ImportedPlayerOverride[] | undefined,
  incoming: ImportedPlayerOverride[]
): ImportedPlayerOverride[] {
  const map = new Map<string, ImportedPlayerOverride>();
  for (const item of prevOverrides ?? []) {
    const key = item.id ? `id:${item.id}` : `name:${normalizeFoldedName(item.name)}`;
    map.set(key, item);
  }
  for (const item of incoming) {
    const key = item.id ? `id:${item.id}` : `name:${normalizeFoldedName(item.name)}`;
    const existing = map.get(key);
    map.set(
      key,
      existing
        ? {
            ...existing,
            ...item,
            ...(existing.nextFixture || item.nextFixture
              ? { nextFixture: { ...(existing.nextFixture ?? {}), ...(item.nextFixture ?? {}) } }
              : {}),
          }
        : item
    );
  }
  return Array.from(map.values());
}

export function parseAndMergeImportedJson(
  rawText: string,
  prevState: PersistedAppState
): { nextState: PersistedAppState; updatedSections: string[] } {
  const parsed = extractJsonFromText(rawText);
  if (!isPlainObject(parsed)) {
    throw new Error('Yapıştırılan veri geçerli bir JSON nesnesi ({ ... }) olmalıdır.');
  }

  const updatedSections: string[] = [];
  let nextWeeklySync = { ...prevState.weeklySync };
  let nextCardInventory: CardInventory = { ...prevState.cardInventory };
  // Strict replace semantics: start fresh so old players/captains/injuries/matches are completely cleared
  let nextImportedOverrides: ImportedPlayerOverride[] = [];
  let nextImportedSquads: Partial<Record<RiskMode, SquadResult>> | undefined = undefined;
  let nextImportedCardPlan = prevState.importedCardPlan ?? null;
  let nextRiskMode = prevState.riskMode;
  let nextLockedCaptainId: string | null = null;
  let nextStandings: StandingsAnalysis | null = prevState.standingsAnalysis;

  const rawGameweek = asNumber(pickProp(parsed, ['gameweek', 'week', 'hafta']));
  if (rawGameweek !== undefined && rawGameweek >= 1 && rawGameweek <= 38) {
    nextWeeklySync.gameweek = Math.round(rawGameweek);
    updatedSections.push(`${nextWeeklySync.gameweek}. Hafta Bilgisi`);
  }

  const rawWeekLabel = asString(pickProp(parsed, ['weekLabel', 'label', 'haftaEtiketi']));
  if (rawWeekLabel) {
    nextWeeklySync.weekLabel = rawWeekLabel;
  } else if (rawGameweek !== undefined) {
    nextWeeklySync.weekLabel = `${Math.round(rawGameweek)}. Hafta · JSON Analiz Seti`;
  }

  const captains = normalizeCaptains(
    pickProp(parsed, ['captainCandidates', 'captains', 'kaptanAdaylari'])
  );
  nextWeeklySync.captainCandidates = captains ?? [];
  if (captains && captains.length > 0) {
    updatedSections.push('Haftanın 3 Kaptan Adayı');
  }

  const injuries = normalizeInjuries(
    pickProp(parsed, ['injuries', 'injuryRadar', 'sakatCezali', 'sakatlar'])
  );
  nextWeeklySync.injuries = injuries ?? [];
  if (injuries) {
    updatedSections.push('Sakat & Cezalı Radarı');
  }

  const matches = normalizeMatches(
    pickProp(parsed, [
      'matches',
      'fixtures',
      'fixturePredictions',
      'haftalikFikstur',
      'fikstur',
      'nostradamusMatches',
      'maclar',
      'tahminler',
    ])
  );
  nextWeeklySync.matches = matches ?? [];
  if (matches && matches.length > 0) {
    updatedSections.push('Haftalık Fikstür Tahminleri');
  }
  const matchLookup = buildMatchLookupMap(nextWeeklySync.matches);

  const cardRadarRaw = pickProp(parsed, ['cardRadar', 'kartRadari']);
  const radarRows = normalizeFixtureRadarRows(
    pickProp(parsed, ['fixtureRadarRows', 'fixtureMatrix', 'kartFiksturRadari']) ??
      (isPlainObject(cardRadarRaw)
        ? pickProp(cardRadarRaw, ['matrixRows', 'fixtureRadarRows'])
        : undefined)
  );
  if (radarRows && radarRows.length > 0) {
    nextWeeklySync.fixtureRadarRows = radarRows;
    updatedSections.push('Kart & Fikstür Radarı');
  }

  const cardPlanOverride = normalizeCardPlanOverride(
    pickProp(parsed, ['cardPlan', 'cardRecommendation']) ?? cardRadarRaw
  );
  if (cardPlanOverride) {
    nextImportedCardPlan = cardPlanOverride;
    if (!updatedSections.includes('Kart & Fikstür Radarı')) {
      updatedSections.push('Kart & Fikstür Radarı');
    }
  }

  const rawCardInv = pickProp(parsed, ['cardInventory', 'kartEnvanteri']);
  if (isPlainObject(rawCardInv)) {
    nextCardInventory = {
      tripleCaptainUsedGw:
        rawCardInv.tripleCaptainUsedGw === null
          ? null
          : (asNumber(rawCardInv.tripleCaptainUsedGw) ?? nextCardInventory.tripleCaptainUsedGw),
      unlimitedBudgetUsedGw:
        rawCardInv.unlimitedBudgetUsedGw === null
          ? null
          : (asNumber(rawCardInv.unlimitedBudgetUsedGw) ?? nextCardInventory.unlimitedBudgetUsedGw),
      secondHalfResetDone:
        typeof rawCardInv.secondHalfResetDone === 'boolean'
          ? rawCardInv.secondHalfResetDone
          : nextCardInventory.secondHalfResetDone,
    };
    if (!updatedSections.includes('Kart & Fikstür Radarı')) {
      updatedSections.push('Kart & Fikstür Radarı');
    }
  }

  const playerUpdates = normalizePlayerOverrides(
    pickProp(parsed, ['playerUpdates', 'playerOverrides', 'players', 'oyuncular'])
  );
  if (playerUpdates && playerUpdates.length > 0) {
    nextImportedOverrides = mergePlayerOverrides([], playerUpdates);
    updatedSections.push('Haftanın Kadrosu (Havuz & xP Güncellemesi)');
  }

  const rawSquadsInput = pickProp(parsed, [
    'tactics',
    'squads',
    'taktikler',
    'kadrolar',
    'ilk11ler',
    'haftaninKadrosu',
    'lineups',
  ]);
  const squadPlayerOverrides = extractOverridesFromSquads(rawSquadsInput);
  if (squadPlayerOverrides.length > 0) {
    nextImportedOverrides = mergePlayerOverrides(nextImportedOverrides, squadPlayerOverrides);
  }

  const squadsMap = normalizeSquadsMap(rawSquadsInput, matchLookup);
  if (squadsMap) {
    nextImportedSquads = squadsMap;
    if (!updatedSections.some((s) => s.startsWith('Haftanın Kadrosu') || s.includes('Taktik'))) {
      updatedSections.push('3 Taktik & İlk 11');
    }
  } else if ((playerUpdates && playerUpdates.length > 0) || injuries || (matches && matches.length > 0)) {
    // Force optimizeSquad to recompute optimal 11 + captain from the replaced pool
    nextImportedSquads = undefined;
    if (!updatedSections.some((s) => s.startsWith('Haftanın Kadrosu') || s.includes('Taktik'))) {
      updatedSections.push('3 Taktik & İlk 11');
    }
  }

  if (nextWeeklySync.captainCandidates.length === 0) {
    const derivedCaptains = deriveCaptainsFromSquads(squadsMap, nextImportedOverrides);
    if (derivedCaptains.length > 0) {
      nextWeeklySync.captainCandidates = derivedCaptains;
    }
  }

  const parsedRiskMode = normalizeRiskMode(pickProp(parsed, ['riskMode', 'riskModu']));
  if (parsedRiskMode) {
    nextRiskMode = parsedRiskMode;
  }

  const rawStandings = pickProp(parsed, ['standingsAnalysis', 'standings']);
  if (isPlainObject(rawStandings)) {
    const userRank = asNumber(rawStandings.userRank);
    const totalTeams = asNumber(rawStandings.totalTeams);
    const userPoints = asNumber(rawStandings.userPoints);
    const leaderPoints = asNumber(rawStandings.leaderPoints);
    if (
      userRank !== undefined &&
      totalTeams !== undefined &&
      userPoints !== undefined &&
      leaderPoints !== undefined
    ) {
      const gapToLeader =
        asNumber(rawStandings.gapToLeader) ?? Math.max(0, leaderPoints - userPoints);
      nextStandings = {
        userRank: Math.max(1, Math.round(userRank)),
        totalTeams: Math.max(1, Math.round(totalTeams)),
        userPoints,
        leaderPoints,
        gapToLeader,
        nextRivalName: asString(rawStandings.nextRivalName, 'Üst Sıra Rakibi'),
        gapToNextRival: asNumber(rawStandings.gapToNextRival) ?? 0,
        recommendedRiskMode:
          normalizeRiskMode(rawStandings.recommendedRiskMode) ?? nextRiskMode,
        tacticalNote: asString(rawStandings.tacticalNote, 'JSON ile aktarılan puan analizi.'),
        analyzedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        source: 'manual',
      };
      nextRiskMode = nextStandings.recommendedRiskMode;
    }
  }

  if (updatedSections.length === 0) {
    throw new Error(
      'JSON içinde uygulanabilir bir analiz alanı bulunamadı (örn: captainCandidates, injuries, matches, playerUpdates, squads, fixtureRadarRows).'
    );
  }

  nextWeeklySync = {
    ...nextWeeklySync,
    syncedAt: new Date().toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
    isLiveSynced: true,
    usedModel: 'Manuel JSON',
    usedGrounding: false,
    fallbackNote: undefined,
  };

  return {
    nextState: {
      ...prevState,
      riskMode: nextRiskMode,
      lockedCaptainId: nextLockedCaptainId,
      standingsAnalysis: nextStandings,
      cardInventory: nextCardInventory,
      weeklySync: nextWeeklySync,
      importedPlayerOverrides: nextImportedOverrides,
      importedSquads: nextImportedSquads,
      importedCardPlan: nextImportedCardPlan,
      lastRawJson: rawText.trim(),
    },
    updatedSections,
  };
}
