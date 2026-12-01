import { SUPER_LIG_PLAYERS } from '@/data/superLigSeed';
import { isBlacklistedTeam } from '@/lib/blacklist';
import { extractJsonFromText } from '@/lib/geminiSchemas';
import { STANDARD_BUDGET_LIMIT } from '@/lib/optimizer';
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
  PlayerStatus,
  Position,
  RiskMode,
  ScoredPlayer,
  SquadResult,
  StandingsAnalysis,
  TeamFixtureCell,
  TeamFixtureRow,
} from '@/types/fantasy';

const BIG4_TEAMS = new Set(['galatasaray', 'fenerbahçe', 'fenerbahce', 'beşiktaş', 'besiktas', 'trabzonspor']);

const VALID_FORMATIONS = new Set<Formation>([
  '3-4-3',
  '3-5-2',
  '4-3-3',
  '4-4-2',
  '4-5-1',
  '5-3-2',
  '5-4-1',
]);

export const SAMPLE_IMPORT_JSON = `{
  "gameweek": 15,
  "weekLabel": "15. Hafta · Özel JSON Analizi",
  "captainCandidates": [
    {
      "playerName": "Victor Osimhen",
      "team": "Galatasaray",
      "position": "FWD",
      "tier": "Banko",
      "opponent": "Sivasspor (D)",
      "xP": 9.8,
      "x2Points": 19.6,
      "x3Points": 29.4,
      "ownership": 64,
      "rationale": "Penaltı + yüksek xG tavanı."
    }
  ],
  "injuries": [
    {
      "playerName": "Mauro Icardi",
      "team": "Galatasaray",
      "status": "injured",
      "note": "Sakat — kadro dışı"
    }
  ],
  "playerUpdates": [
    {
      "name": "Victor Osimhen",
      "team": "Galatasaray",
      "xP": 9.8,
      "nextFixture": { "opponent": "Sivasspor", "opponentShort": "SVS", "isHome": false, "fdr": 2 }
    }
  ]
}`;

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

function normalizeName(name: string): string {
  return name.toLocaleLowerCase('tr-TR').trim();
}

function normalizePosition(value: unknown, fallback: Position = 'MID'): Position {
  const raw = asString(value).toUpperCase();
  if (raw === 'GK' || raw === 'KL') return 'GK';
  if (raw === 'DEF') return 'DEF';
  if (raw === 'MID' || raw === 'OS') return 'MID';
  if (raw === 'FWD' || raw === 'FV') return 'FWD';
  return fallback;
}

function normalizeStatus(value: unknown, fallback: PlayerStatus = 'available'): PlayerStatus {
  const raw = normalizeName(asString(value));
  if (raw === 'injured' || raw === 'sakat') return 'injured';
  if (raw === 'suspended' || raw === 'cezalı' || raw === 'cezali') return 'suspended';
  if (raw === 'doubtful' || raw === 'şüpheli' || raw === 'supheli') return 'doubtful';
  if (raw === 'available' || raw === 'hazır' || raw === 'hazir') return 'available';
  return fallback;
}

function normalizeTier(value: unknown, index: number): CaptainCandidate['tier'] {
  const raw = normalizeName(asString(value));
  if (raw === 'banko') return 'Banko';
  if (raw === 'dengeli') return 'Dengeli';
  if (raw === 'sürpriz' || raw === 'surpriz' || raw === 'differential') return 'Sürpriz';
  return index === 0 ? 'Banko' : index === 1 ? 'Dengeli' : 'Sürpriz';
}

function normalizeCaptains(raw: unknown): CaptainCandidate[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CaptainCandidate[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const playerName = asString(pickProp(item, ['playerName', 'name', 'oyuncu']));
    const team = asString(pickProp(item, ['team', 'takim']));
    if (!playerName || !team || isBlacklistedTeam(team)) continue;

    const xP = round1(asNumber(pickProp(item, ['xP', 'xp', 'expectedPoints'])) ?? 6.5);
    const x2Points = round1(asNumber(pickProp(item, ['x2Points', 'x2'])) ?? xP * 2);
    const x3Points = round1(asNumber(pickProp(item, ['x3Points', 'x3'])) ?? xP * 3);

    out.push({
      playerName,
      team,
      position: normalizePosition(pickProp(item, ['position', 'pos', 'mevki']), 'FWD'),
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
    const team = asString(pickProp(item, ['team', 'takim']));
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

function normalizeMatches(raw: unknown): NostradamusMatch[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: NostradamusMatch[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const homeTeam = asString(pickProp(item, ['homeTeam', 'home', 'evSahibi']));
    const awayTeam = asString(pickProp(item, ['awayTeam', 'away', 'deplasman']));
    if (!homeTeam || !awayTeam || isBlacklistedTeam(homeTeam) || isBlacklistedTeam(awayTeam)) {
      continue;
    }

    const rawResult = asString(pickProp(item, ['predictedResult', 'result', 'tahmin'])).toUpperCase();
    const predictedResult: NostradamusMatch['predictedResult'] =
      rawResult === 'MS 1' || rawResult === 'MS X' || rawResult === 'MS 2'
        ? rawResult
        : rawResult === '1'
          ? 'MS 1'
          : rawResult === 'X' || rawResult === '0'
            ? 'MS X'
            : rawResult === '2'
              ? 'MS 2'
              : 'MS 1';

    out.push({
      id: asString(item.id, `json-m-${i + 1}`),
      homeTeam,
      awayTeam,
      kickoff: asString(pickProp(item, ['kickoff', 'time', 'tarih']), 'Hafta Sonu'),
      predictedScore: asString(pickProp(item, ['predictedScore', 'score', 'skor']), '1 - 0'),
      predictedResult,
      confidence: Math.round(
        clamp(asNumber(pickProp(item, ['confidence', 'guven'])) ?? 65, 30, 99)
      ),
      keyPick: asString(pickProp(item, ['keyPick', 'pick', 'oneri']), predictedResult),
      reasoning: asString(
        pickProp(item, ['reasoning', 'rationale', 'gerekce']),
        'JSON içe aktarma tahmini.'
      ),
      fdrHome: clampFdr(pickProp(item, ['fdrHome', 'homeFdr']), 3),
      fdrAway: clampFdr(pickProp(item, ['fdrAway', 'awayFdr']), 3),
    });
  }

  return out;
}

function normalizeFixtureRadarRows(raw: unknown): TeamFixtureRow[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TeamFixtureRow[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const team = asString(pickProp(item, ['team', 'takim']));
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
      typeof item.isBig4 === 'boolean' ? item.isBig4 : BIG4_TEAMS.has(normalizeName(team));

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
    const team = asString(pickProp(item, ['team', 'takim']));
    if ((!name && !id) || (team && isBlacklistedTeam(team))) continue;

    const rawNext = pickProp(item, ['nextFixture', 'fixture']);
    let nextFixture: ImportedPlayerOverride['nextFixture'];
    if (isPlainObject(rawNext)) {
      const opponent = asString(pickProp(rawNext, ['opponent', 'rakip']));
      if (!opponent || !isBlacklistedTeam(opponent)) {
        nextFixture = {
          ...(opponent ? { opponent } : {}),
          ...(asString(rawNext.opponentShort) ? { opponentShort: asString(rawNext.opponentShort) } : {}),
          ...(typeof rawNext.isHome === 'boolean' ? { isHome: rawNext.isHome } : {}),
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

    const rawStatus = pickProp(item, ['status', 'durum']);
    const rawPos = pickProp(item, ['position', 'pos', 'mevki']);

    out.push({
      ...(id ? { id } : {}),
      name: name || id,
      ...(team ? { team } : {}),
      ...(asString(item.teamShort) ? { teamShort: asString(item.teamShort) } : {}),
      ...(rawPos !== undefined ? { position: normalizePosition(rawPos) } : {}),
      ...(asNumber(pickProp(item, ['price', 'fiyat'])) !== undefined
        ? { price: asNumber(pickProp(item, ['price', 'fiyat'])) }
        : {}),
      ...(asNumber(pickProp(item, ['ownership', 'sahiplik'])) !== undefined
        ? { ownership: asNumber(pickProp(item, ['ownership', 'sahiplik'])) }
        : {}),
      ...(asNumber(pickProp(item, ['xP', 'xp', 'expectedPoints'])) !== undefined
        ? { xP: asNumber(pickProp(item, ['xP', 'xp', 'expectedPoints'])) }
        : {}),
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
      ...(nextFixture ? { nextFixture } : {}),
    });
  }

  return out;
}

const SEED_BY_ID = new Map(SUPER_LIG_PLAYERS.map((p) => [p.id, p]));
const SEED_BY_NAME = new Map(SUPER_LIG_PLAYERS.map((p) => [normalizeName(p.name), p]));

function hydrateImportedPlayer(
  raw: unknown,
  riskMode: RiskMode,
  fallbackIndex: number
): ScoredPlayer | null {
  if (!isPlainObject(raw)) return null;
  const id = asString(raw.id);
  const name = asString(pickProp(raw, ['name', 'playerName', 'oyuncu']));
  const seed = (id ? SEED_BY_ID.get(id) : undefined) ?? (name ? SEED_BY_NAME.get(normalizeName(name)) : undefined);

  const team = asString(pickProp(raw, ['team', 'takim']), seed?.team ?? '');
  if ((!name && !seed) || !team || isBlacklistedTeam(team)) return null;

  const xPOverride = asNumber(pickProp(raw, ['xP', 'xp', 'expectedPoints']));
  const rawNext = pickProp(raw, ['nextFixture', 'fixture']);
  const nextObj = isPlainObject(rawNext) ? rawNext : undefined;

  const basePlayer: Player = {
    id: id || seed?.id || `json-p-${fallbackIndex}`,
    name: name || seed?.name || 'Oyuncu',
    team,
    teamShort: asString(
      pickProp(raw, ['teamShort', 'short']),
      seed?.teamShort ?? team.slice(0, 3).toUpperCase()
    ),
    position: normalizePosition(pickProp(raw, ['position', 'pos', 'mevki']), seed?.position ?? 'MID'),
    price: round1(asNumber(pickProp(raw, ['price', 'fiyat'])) ?? seed?.price ?? 5.5),
    ownership: round1(clamp(asNumber(pickProp(raw, ['ownership', 'sahiplik'])) ?? seed?.ownership ?? 15, 0, 100)),
    baseGoalsPer90: seed?.baseGoalsPer90 ?? 0.25,
    baseAssistsPer90: seed?.baseAssistsPer90 ?? 0.2,
    baseCleanSheetRate: seed?.baseCleanSheetRate ?? 0.3,
    baseSavesPer90: seed?.baseSavesPer90 ?? 0,
    isPenaltyTaker:
      typeof raw.isPenaltyTaker === 'boolean' ? raw.isPenaltyTaker : (seed?.isPenaltyTaker ?? false),
    isSetPieceTaker:
      typeof raw.isSetPieceTaker === 'boolean' ? raw.isSetPieceTaker : (seed?.isSetPieceTaker ?? false),
    isAttackingDefender:
      typeof raw.isAttackingDefender === 'boolean'
        ? raw.isAttackingDefender
        : (seed?.isAttackingDefender ?? false),
    status: normalizeStatus(pickProp(raw, ['status', 'durum']), seed?.status ?? 'available'),
    statusNote: asString(pickProp(raw, ['statusNote', 'note'])) || seed?.statusNote,
    ceilingRating: asNumber(raw.ceilingRating) ?? seed?.ceilingRating ?? 78,
    ...(xPOverride !== undefined ? { xPOverride } : {}),
    nextFixture: {
      opponent: asString(nextObj?.opponent, seed?.nextFixture.opponent ?? 'Rakip'),
      opponentShort: asString(
        nextObj?.opponentShort,
        seed?.nextFixture.opponentShort ?? 'RKP'
      ),
      isHome:
        typeof nextObj?.isHome === 'boolean'
          ? nextObj.isHome
          : (seed?.nextFixture.isHome ?? true),
      fdr: clampFdr(nextObj?.fdr, seed?.nextFixture.fdr ?? 3),
      opponentConcededLast5:
        asNumber(nextObj?.opponentConcededLast5) ?? seed?.nextFixture.opponentConcededLast5 ?? 6,
      opponentCardsLast5:
        asNumber(nextObj?.opponentCardsLast5) ?? seed?.nextFixture.opponentCardsLast5 ?? 10,
    },
  };

  const scored = scorePlayer(basePlayer, riskMode);
  const customReasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 3)
    : undefined;

  return {
    ...scored,
    ...(customReasons && customReasons.length > 0 ? { reasons: customReasons } : {}),
  };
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

function normalizeImportedSquad(raw: unknown, riskMode: RiskMode): SquadResult | undefined {
  if (!isPlainObject(raw)) return undefined;
  const rawStarters = pickProp(raw, ['starters', 'ilk11', 'startingXI']);
  if (!Array.isArray(rawStarters) || rawStarters.length === 0) return undefined;

  const starters = rawStarters
    .map((p, idx) => hydrateImportedPlayer(p, riskMode, idx))
    .filter((p): p is ScoredPlayer => p !== null);
  if (starters.length === 0) return undefined;

  const rawBench = pickProp(raw, ['bench', 'yedekler']);
  const bench = Array.isArray(rawBench)
    ? rawBench
        .map((p, idx) => hydrateImportedPlayer(p, riskMode, 100 + idx))
        .filter((p): p is ScoredPlayer => p !== null)
    : [];

  const sortedByXp = [...starters].sort((a, b) => b.xP - a.xP);
  const rawCapId = asString(pickProp(raw, ['captainId', 'captain']));
  const captain =
    starters.find((p) => p.id === rawCapId || normalizeName(p.name) === normalizeName(rawCapId)) ??
    sortedByXp[0];

  const rawViceId = asString(pickProp(raw, ['viceCaptainId', 'viceCaptain']));
  const vice =
    starters.find(
      (p) =>
        p.id !== captain.id &&
        (p.id === rawViceId || normalizeName(p.name) === normalizeName(rawViceId))
    ) ??
    sortedByXp.find((p) => p.id !== captain.id) ??
    captain;

  const starterXP = round2(starters.reduce((sum, p) => sum + p.xP, 0));
  const captainBonusXP = round2(captain.xP);
  const totalProjectedXP = round2(starterXP + captainBonusXP);
  const totalCost = round1([...starters, ...bench].reduce((sum, p) => sum + p.price, 0));
  const unlimitedBudget = Boolean(raw.unlimitedBudget);

  return {
    starters,
    bench,
    formation: inferFormation(starters, raw.formation),
    captainId: captain.id,
    viceCaptainId: vice.id,
    totalCost,
    remainingBudget: unlimitedBudget ? 0 : round1(Math.max(0, STANDARD_BUDGET_LIMIT - totalCost)),
    starterXP,
    captainBonusXP,
    totalProjectedXP,
    unlimitedBudget,
    riskMode,
  };
}

function normalizeSquadsMap(raw: unknown): Partial<Record<RiskMode, SquadResult>> | undefined {
  if (!isPlainObject(raw)) return undefined;
  const result: Partial<Record<RiskMode, SquadResult>> = {};

  const modeMapping: Array<{ mode: RiskMode; keys: string[] }> = [
    { mode: 'balanced', keys: ['balanced', 'dengeli'] },
    { mode: 'aggressive', keys: ['aggressive', 'agresif', 'agresifTirmanis'] },
    { mode: 'all_in', keys: ['all_in', 'allIn', 'all-in', 'kumar'] },
  ];

  for (const entry of modeMapping) {
    const candidate = pickProp(raw, entry.keys);
    const normalized = normalizeImportedSquad(candidate, entry.mode);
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

function normalizeRiskMode(value: unknown): RiskMode | undefined {
  const raw = normalizeName(asString(value));
  if (raw === 'balanced' || raw === 'dengeli') return 'balanced';
  if (raw === 'aggressive' || raw === 'agresif') return 'aggressive';
  if (raw === 'all_in' || raw === 'all-in' || raw === 'allin') return 'all_in';
  return undefined;
}

function mergePlayerOverrides(
  prevOverrides: ImportedPlayerOverride[] | undefined,
  incoming: ImportedPlayerOverride[]
): ImportedPlayerOverride[] {
  const map = new Map<string, ImportedPlayerOverride>();
  for (const item of prevOverrides ?? []) {
    const key = item.id ? `id:${item.id}` : `name:${normalizeName(item.name)}`;
    map.set(key, item);
  }
  for (const item of incoming) {
    const key = item.id ? `id:${item.id}` : `name:${normalizeName(item.name)}`;
    const existing = map.get(key);
    map.set(key, existing ? { ...existing, ...item } : item);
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
  let nextImportedOverrides = prevState.importedPlayerOverrides ?? [];
  let nextImportedSquads = prevState.importedSquads;
  let nextImportedCardPlan = prevState.importedCardPlan ?? null;
  let nextRiskMode = prevState.riskMode;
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
  if (captains && captains.length > 0) {
    nextWeeklySync.captainCandidates = captains;
    updatedSections.push('Haftanın 3 Kaptan Adayı');
  }

  const injuries = normalizeInjuries(
    pickProp(parsed, ['injuries', 'injuryRadar', 'sakatCezali', 'sakatlar'])
  );
  if (injuries) {
    nextWeeklySync.injuries = injuries;
    updatedSections.push('Sakat & Cezalı Radarı');
  }

  const matches = normalizeMatches(
    pickProp(parsed, ['matches', 'nostradamusMatches', 'fixtures', 'maclar'])
  );
  if (matches && matches.length > 0) {
    nextWeeklySync.matches = matches;
    updatedSections.push('Nostradamus Maç Tahminleri');
  }

  const cardRadarRaw = pickProp(parsed, ['cardRadar', 'kartRadari']);
  const radarRows = normalizeFixtureRadarRows(
    pickProp(parsed, ['fixtureRadarRows', 'fixtureMatrix', 'kartFiksturRadari']) ??
      (isPlainObject(cardRadarRaw) ? pickProp(cardRadarRaw, ['matrixRows', 'fixtureRadarRows']) : undefined)
  );
  if (radarRows && radarRows.length > 0) {
    nextWeeklySync.fixtureRadarRows = radarRows;
    updatedSections.push('Kart & Fikstür Radarı');
  }

  const cardPlanOverride = normalizeCardPlanOverride(
    pickProp(parsed, ['cardPlan', 'cardRecommendation']) ?? cardRadarRaw
  );
  if (cardPlanOverride) {
    nextImportedCardPlan = { ...(nextImportedCardPlan ?? {}), ...cardPlanOverride };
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
    nextImportedOverrides = mergePlayerOverrides(nextImportedOverrides, playerUpdates);
    updatedSections.push('Haftanın Kadrosu (xP Güncellemesi)');
  }

  const squadsMap = normalizeSquadsMap(
    pickProp(parsed, ['squads', 'haftaninKadrosu', 'kadrolar'])
  );
  if (squadsMap) {
    nextImportedSquads = { ...(nextImportedSquads ?? {}), ...squadsMap };
    if (!updatedSections.some((s) => s.startsWith('Haftanın Kadrosu'))) {
      updatedSections.push('Haftanın Kadrosu');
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
      standingsAnalysis: nextStandings,
      cardInventory: nextCardInventory,
      weeklySync: nextWeeklySync,
      importedPlayerOverrides: nextImportedOverrides,
      importedSquads: nextImportedSquads,
      importedCardPlan: nextImportedCardPlan,
    },
    updatedSections,
  };
}
