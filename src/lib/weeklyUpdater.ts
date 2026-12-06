import { assertNoBlacklistedPlayers, isBlacklistedTeam } from '@/lib/blacklist';
import { GEMINI_DEEP_RESEARCH_PROMPT } from '@/lib/deepResearchPrompt';
import {
  buildFixtureMapFromSnapshot,
  candidateToPlayer,
  fetchLiveSuperLigSnapshot,
  LiveFixture,
  LiveSuperLigSnapshot,
  LiveTeamStanding,
  normalizeTurkishTeamName,
} from '@/lib/espnLive';
import { extractJsonFromText } from '@/lib/geminiSchemas';
import {
  extractTextFromGenerateContent,
  GenerateContentRequest,
  isAuthError,
  postGenerateContent,
} from '@/lib/geminiSync';
import { parseAndMergeImportedJson } from '@/lib/jsonImporter';
import { buildThreeTacticalSquads, MAX_PLAYERS_PER_CLUB, TACTIC_DEFAULTS } from '@/lib/optimizer';
import { buildActivePlayersPool, normalizeFoldedName } from '@/lib/playerPool';
import { scorePlayer } from '@/lib/scoring';
import { DEFAULT_APP_STATE } from '@/lib/storage';
import {
  CaptainCandidate,
  InjuryReport,
  NostradamusMatch,
  Player,
  PlayerStatus,
  RiskMode,
  ScoredPlayer,
  SquadResult,
} from '@/types/fantasy';

export const CLOUD_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
] as const;

export const DEFAULT_CLOUD_TIMEOUT_MS = 90_000;

export interface WeeklyFilePlayer {
  id: string;
  name: string;
  team: string;
  teamShort: string;
  position: Player['position'];
  price: number;
  ownership: number;
  xP?: number;
  ceilingRating: number;
  isPenaltyTaker: boolean;
  isSetPieceTaker: boolean;
  isAttackingDefender: boolean;
  status: Player['status'];
  statusNote?: string;
  nextFixture: Player['nextFixture'];
  reasons?: string[];
}

export interface WeeklyFileTactic {
  name: string;
  subtitle: string;
  summary: string;
  formation: SquadResult['formation'];
  captain: string;
  viceCaptain: string;
  starters: WeeklyFilePlayer[];
  bench: WeeklyFilePlayer[];
}

export interface WeeklyFilePayload {
  gameweek: number;
  weekLabel: string;
  updatedAt: string;
  generatedBy: {
    model: string;
    usedGrounding: boolean;
  };
  matches: NostradamusMatch[];
  injuries: InjuryReport[];
  captainCandidates: CaptainCandidate[];
  players: WeeklyFilePlayer[];
  tactics: Record<RiskMode, WeeklyFileTactic>;
}

export function buildCloudWeeklyPrompt(now: Date = new Date(), gameweekHint?: string): string {
  const istanbulDate = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(now);

  const hintLine = gameweekHint?.trim()
    ? `HEDEF HAFTA İPUCU: Özellikle "${gameweekHint.trim()}. hafta" Trendyol Süper Lig fikstürünü araştır ve "gameweek" alanını buna göre doldur.`
    : 'HEDEF HAFTA: Bugünkü tarihe göre oynanacak ilk yaklaşan Trendyol Süper Lig maç haftasını Google Search ile doğrula ve "gameweek" alanını gerçek hafta numarasıyla doldur.';

  return `Bugünün tarihi (Türkiye saati): ${istanbulDate}.
${hintLine}

${GEMINI_DEEP_RESEARCH_PROMPT}`;
}

export function buildGroundedEnrichmentPrompt(
  snapshot: LiveSuperLigSnapshot,
  now: Date = new Date()
): string {
  const istanbulDate = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(now);

  const standingsText = snapshot.standings
    .filter((s) => !isBlacklistedTeam(s.team))
    .slice(0, 18)
    .map((s) => `${s.rank}. ${s.team} (${s.gamesPlayed}O ${s.points}P ${s.goalsFor}:${s.goalsAgainst})`)
    .join(' | ');

  const matchesText = snapshot.matches
    .map(
      (m) =>
        `- id="${m.id}": ${m.homeTeam} vs ${m.awayTeam} (${m.kickoff}, baz FDR ev:${m.fdrHome} dep:${m.fdrAway})`
    )
    .join('\n');

  // Group verified active roster players by club for concise grounding context
  const byTeam = new Map<string, string[]>();
  for (const p of snapshot.players) {
    const list = byTeam.get(p.team) ?? [];
    list.push(`${p.name} (${p.position}, ${p.goals}G/${p.assists}A)`);
    byTeam.set(p.team, list);
  }
  const rosterText = Array.from(byTeam.entries())
    .map(([team, list]) => `- ${team}: ${list.join(', ')}`)
    .join('\n');

  return `Bugünün tarihi (Türkiye saati): ${istanbulDate}.
Sezon: ${snapshot.seasonLabel} · Yaklaşan Hafta: ${snapshot.gameweek}. Hafta.

AŞAĞIDAKİ VERİLER CANLI RESMİ API'DEN ALINMIŞ GERÇEK FİKSTÜR VE AKTİF 2026-27 KADROLARIDIR.
KESİN KURAL: Aşağıdaki fikstür veya kadrolar dışından eski/emekli/transfer olmuş hiçbir oyuncu adı UYDURMA. Amedspor / Amed SFK'dan asla bahsetme.

PUAN DURUMU:
${standingsText}

HAFTANIN GERÇEK MAÇLARI:
${matchesText}

AKTİF 2026-27 TAKIM KADROLARI (önemli oyuncular):
${rosterText}

GÖREVİN:
Google Search ile bu haftanın (Aralık 2026, ${snapshot.gameweek}. hafta) güncel Trendyol Süper Lig sakatlık, kart cezası, kadro dışı ve maç önü form haberlerini ara ve YALNIZCA aşağıdaki JSON formatında yanıt ver:
{
  "injuries": [
    {
      "playerName": "Oyuncu Adı",
      "team": "Takım Adı",
      "status": "injured" | "suspended" | "doubtful",
      "note": "Güncel sakatlık veya kart cezası nedeni"
    }
  ],
  "matchPredictions": [
    {
      "id": "m1 (yukarıdaki gerçek match id)",
      "predictedScore": "2 - 1",
      "predictedResult": "MS 1" | "MS X" | "MS 2",
      "confidence": 75,
      "keyPick": "Kısa fantezi önerisi",
      "reasoning": "Güncel form ve eksiklere dayalı 1-2 cümlelik analiz.",
      "fdrHome": 2,
      "fdrAway": 4
    }
  ],
  "playerTags": [
    {
      "name": "Yukarıdaki listeden oyuncu adı",
      "team": "Takım Adı",
      "isPenaltyTaker": true,
      "isSetPieceTaker": false,
      "isAttackingDefender": false,
      "status": "available" | "doubtful" | "injured" | "suspended",
      "statusNote": "Varsa kısa not",
      "reason": "Güncel form/duran top notu"
    }
  ]
}

KURALLAR:
1. Sakat veya cezalı olan yıldızları (örn. uzun süreli sakatlığı veya sarı/kırmızı kart cezası bulunanları) Google Search ile doğrulayıp "injuries" dizisine mutlaka ekle.
2. "matchPredictions" dizisinde yukarıdaki her maç id'si için bir tahmin döndür.
3. Sadece geçerli ham JSON döndür; markdown veya ekstra anlatım yazma.`;
}

function serializePlayer(p: Player | ScoredPlayer): WeeklyFilePlayer {
  const xP = 'xP' in p ? p.xP : p.xPOverride;
  const reasons = 'reasons' in p && p.reasons.length > 0 ? p.reasons : p.customReasons;
  return {
    id: p.id,
    name: p.name,
    team: p.team,
    teamShort: p.teamShort,
    position: p.position,
    price: p.price,
    ownership: p.ownership,
    ...(xP !== undefined ? { xP } : {}),
    ceilingRating: p.ceilingRating,
    isPenaltyTaker: p.isPenaltyTaker,
    isSetPieceTaker: p.isSetPieceTaker,
    isAttackingDefender: p.isAttackingDefender,
    status: p.status,
    ...(p.statusNote ? { statusNote: p.statusNote } : {}),
    nextFixture: p.nextFixture,
    ...(reasons && reasons.length > 0 ? { reasons } : {}),
  };
}

function serializeTactic(squad: SquadResult, mode: RiskMode): WeeklyFileTactic {
  const defaults = TACTIC_DEFAULTS[mode];
  const captain = squad.starters.find((p) => p.id === squad.captainId) ?? squad.starters[0];
  const vice =
    squad.starters.find((p) => p.id === squad.viceCaptainId) ??
    squad.starters.find((p) => p.id !== captain?.id) ??
    captain;

  return {
    name: squad.tacticName ?? defaults.name,
    subtitle: squad.tacticSubtitle ?? defaults.subtitle,
    summary: squad.tacticSummary ?? defaults.defaultSummary,
    formation: squad.formation,
    captain: captain?.name ?? '',
    viceCaptain: vice?.name ?? '',
    starters: squad.starters.map(serializePlayer),
    bench: squad.bench.map(serializePlayer),
  };
}

function exceedsClubCap(squad: SquadResult): boolean {
  const counts = new Map<string, number>();
  for (const p of [...squad.starters, ...squad.bench]) {
    const key = normalizeFoldedName(p.team);
    const next = (counts.get(key) ?? 0) + 1;
    if (next > MAX_PLAYERS_PER_CLUB) return true;
    counts.set(key, next);
  }
  return false;
}

export function validateAndBuildWeeklyOutput(
  rawText: string,
  meta: { model?: string; usedGrounding?: boolean; generatedAt?: string } = {}
): WeeklyFilePayload {
  const { nextState } = parseAndMergeImportedJson(rawText, DEFAULT_APP_STATE);

  if (nextState.weeklySync.matches.length < 6) {
    throw new Error(
      `Yetersiz maç tahmini (${nextState.weeklySync.matches.length}); haftalık fikstür için en az 6 maç bekleniyor.`
    );
  }

  for (const m of nextState.weeklySync.matches) {
    if (isBlacklistedTeam(m.homeTeam) || isBlacklistedTeam(m.awayTeam)) {
      throw new Error(`Kara liste ihlali: Maç listesinde yasaklı takım (${m.homeTeam} / ${m.awayTeam}).`);
    }
  }
  assertNoBlacklistedPlayers(
    nextState.weeklySync.injuries.map((i) => ({ name: i.playerName, team: i.team }))
  );
  assertNoBlacklistedPlayers(
    nextState.weeklySync.captainCandidates.map((c) => ({ name: c.playerName, team: c.team }))
  );

  const activePlayers = buildActivePlayersPool({
    basePlayers: [],
    matches: nextState.weeklySync.matches,
    injuries: nextState.weeklySync.injuries,
    playerOverrides: nextState.importedPlayerOverrides,
    captainCandidates: nextState.weeklySync.captainCandidates,
  });

  assertNoBlacklistedPlayers(activePlayers);

  // Filter out any imported tactics that violate club cap (>3) or budget (>100M) so optimizer rebuilds cleanly
  let sanitizedImported = nextState.importedSquads;
  if (sanitizedImported) {
    const kept: Partial<Record<RiskMode, SquadResult>> = {};
    for (const mode of ['balanced', 'aggressive', 'all_in'] as RiskMode[]) {
      const sq = sanitizedImported[mode];
      if (sq && !exceedsClubCap(sq) && sq.totalCost <= 100.0) {
        kept[mode] = sq;
      }
    }
    sanitizedImported = Object.keys(kept).length > 0 ? kept : undefined;
  }

  const tacticalSquads = buildThreeTacticalSquads({
    players: activePlayers,
    importedSquads: sanitizedImported,
    unlimitedBudget: false,
    includeDoubtful: false,
  });

  const modes: RiskMode[] = ['balanced', 'aggressive', 'all_in'];
  for (const mode of modes) {
    const sq = tacticalSquads[mode];
    if (sq.starters.length !== 11) {
      throw new Error(
        `"${mode}" taktiği için 11 kişilik ilk 11 tamamlanamadı (${sq.starters.length} oyuncu).`
      );
    }
    assertNoBlacklistedPlayers([...sq.starters, ...sq.bench]);
  }

  // Merge activePlayers with any starter/bench players present only inside tactics
  const playerMap = new Map<string, WeeklyFilePlayer>();
  for (const p of activePlayers) {
    playerMap.set(normalizeFoldedName(p.name), serializePlayer(p));
  }
  for (const mode of modes) {
    for (const p of [...tacticalSquads[mode].starters, ...tacticalSquads[mode].bench]) {
      const key = normalizeFoldedName(p.name);
      if (!playerMap.has(key)) {
        playerMap.set(key, serializePlayer(p));
      }
    }
  }

  const gameweek = nextState.weeklySync.gameweek || 1;
  const weekLabel =
    nextState.weeklySync.weekLabel && !nextState.weeklySync.weekLabel.includes('Veri Bekleniyor')
      ? nextState.weeklySync.weekLabel
      : `${gameweek}. Hafta · Otomatik Bulut Analizi`;

  return {
    gameweek,
    weekLabel,
    updatedAt: meta.generatedAt ?? new Date().toISOString(),
    generatedBy: {
      model: meta.model ?? CLOUD_GEMINI_MODELS[0],
      usedGrounding: Boolean(meta.usedGrounding),
    },
    matches: nextState.weeklySync.matches,
    injuries: nextState.weeklySync.injuries,
    captainCandidates: nextState.weeklySync.captainCandidates,
    players: Array.from(playerMap.values()),
    tactics: {
      balanced: serializeTactic(tacticalSquads.balanced, 'balanced'),
      aggressive: serializeTactic(tacticalSquads.aggressive, 'aggressive'),
      all_in: serializeTactic(tacticalSquads.all_in, 'all_in'),
    },
  };
}

interface GeminiEnrichmentPayload {
  injuries?: Array<{
    playerName?: string;
    name?: string;
    team?: string;
    status?: string;
    note?: string;
  }>;
  matchPredictions?: Array<{
    id?: string;
    homeTeam?: string;
    awayTeam?: string;
    predictedScore?: string;
    predictedResult?: string;
    confidence?: number;
    keyPick?: string;
    reasoning?: string;
    fdrHome?: number;
    fdrAway?: number;
  }>;
  playerTags?: Array<{
    name?: string;
    team?: string;
    isPenaltyTaker?: boolean;
    isSetPieceTaker?: boolean;
    isAttackingDefender?: boolean;
    status?: string;
    statusNote?: string;
    reason?: string;
  }>;
}

function buildStatisticalMatchPrediction(
  fixture: LiveFixture,
  standingByTeam: Map<string, LiveTeamStanding>
): NostradamusMatch {
  const homeSt = standingByTeam.get(normalizeFoldedName(fixture.homeTeam));
  const awaySt = standingByTeam.get(normalizeFoldedName(fixture.awayTeam));

  const homeStrength = homeSt ? (19 - homeSt.rank) + 3 : 10;
  const awayStrength = awaySt ? 19 - awaySt.rank : 8;
  const diff = homeStrength - awayStrength;

  let predictedScore = '1 - 1';
  let predictedResult: NostradamusMatch['predictedResult'] = 'MS X';
  let confidence = 58;

  if (diff >= 7) {
    predictedScore = '2 - 0';
    predictedResult = 'MS 1';
    confidence = 78;
  } else if (diff >= 3) {
    predictedScore = '2 - 1';
    predictedResult = 'MS 1';
    confidence = 69;
  } else if (diff <= -6) {
    predictedScore = '0 - 2';
    predictedResult = 'MS 2';
    confidence = 74;
  } else if (diff <= -3) {
    predictedScore = '1 - 2';
    predictedResult = 'MS 2';
    confidence = 66;
  }

  return {
    id: fixture.id,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    kickoff: fixture.kickoff,
    predictedScore,
    predictedResult,
    confidence,
    keyPick:
      predictedResult === 'MS 1'
        ? `${fixture.homeTeam} Galibiyeti`
        : predictedResult === 'MS 2'
          ? `${fixture.awayTeam} Galibiyeti`
          : 'Dengeli Mücadele / KG Var',
    reasoning: `${fixture.homeTeam} (${homeSt?.rank ?? '-'}. sıra) ile ${fixture.awayTeam} (${awaySt?.rank ?? '-'}. sıra) güncel puan ve gol istatistiklerine dayalı istatistiksel tahmin.`,
    fdrHome: fixture.fdrHome,
    fdrAway: fixture.fdrAway,
  };
}

function normalizeEnrichmentStatus(raw: string | undefined): PlayerStatus | undefined {
  const folded = normalizeFoldedName(raw ?? '');
  if (folded === 'injured' || folded === 'sakat') return 'injured';
  if (folded === 'suspended' || folded === 'cezali') return 'suspended';
  if (folded === 'doubtful' || folded === 'supheli') return 'doubtful';
  if (folded === 'available' || folded === 'hazir') return 'available';
  return undefined;
}

function matchesPlayerName(player: Player, targetName: string, targetTeam?: string): boolean {
  const pFold = normalizeFoldedName(player.name);
  const tFold = normalizeFoldedName(targetName);
  if (!tFold) return false;
  if (pFold === tFold) return true;

  if (targetTeam) {
    const normTeam = normalizeFoldedName(normalizeTurkishTeamName(targetTeam));
    if (normalizeFoldedName(player.team) !== normTeam) return false;
  }

  // Surname / partial token match when team matches (or token length >= 5)
  const tParts = tFold.split(' ').filter((w) => w.length >= 4);
  const pParts = pFold.split(' ');
  return tParts.length > 0 && tParts.every((part) => pParts.includes(part));
}

function deriveTopThreeCaptains(tactics: Record<RiskMode, SquadResult>): CaptainCandidate[] {
  const modeMeta: Array<{ mode: RiskMode; tier: CaptainCandidate['tier'] }> = [
    { mode: 'balanced', tier: 'Banko' },
    { mode: 'aggressive', tier: 'Dengeli' },
    { mode: 'all_in', tier: 'Sürpriz' },
  ];

  const out: CaptainCandidate[] = [];
  const seen = new Set<string>();

  for (const { mode, tier } of modeMeta) {
    const sq = tactics[mode];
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
      xP: Math.round(cap.xP * 10) / 10,
      x2Points: Math.round(cap.xP * 20) / 10,
      x3Points: Math.round(cap.xP * 30) / 10,
      ownership: cap.ownership,
      rationale:
        cap.reasons[0] ?? `${sq.tacticName ?? tier} taktiğinin öne çıkan kaptan tercihi.`,
    });
  }

  return out;
}

function buildPayloadRequest(promptText: string, useGoogleSearch: boolean): GenerateContentRequest {
  const base: GenerateContentRequest = {
    systemInstruction: {
      parts: [
        {
          text: 'Sen Trendyol Süper Lig ve TFF Fantezi Lig baş veri analistisin. Her zaman yalnızca geçerli ham JSON nesnesi döndür.',
        },
      ],
    },
    contents: [{ role: 'user', parts: [{ text: promptText }] }],
  };

  if (useGoogleSearch) {
    return {
      ...base,
      tools: [{ googleSearch: {} }],
      generationConfig: {
        temperature: 0.2,
      },
    };
  }

  return {
    ...base,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  };
}

export interface GenerateCloudWeeklyOptions {
  fetchImpl?: typeof fetch;
  models?: readonly string[];
  timeoutMs?: number;
  gameweekHint?: string;
  now?: Date;
  snapshot?: LiveSuperLigSnapshot;
}

export async function generateCloudWeeklyJson(
  apiKey: string,
  options: GenerateCloudWeeklyOptions = {}
): Promise<{ payload: WeeklyFilePayload; model: string; usedGrounding: boolean }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const models = options.models ?? CLOUD_GEMINI_MODELS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS;
  const now = options.now ?? new Date();

  // Stage 1: Fetch real 2026-27 fixtures, standings, and active rosters from ESPN
  const snapshot = options.snapshot ?? (await fetchLiveSuperLigSnapshot({ fetchImpl, now }));
  const gameweek =
    options.gameweekHint && Number.isFinite(Number(options.gameweekHint))
      ? Math.round(Number(options.gameweekHint))
      : snapshot.gameweek;

  // Stage 2: Enrich via Gemini Google Search Grounding (injuries, match reasoning, set-piece roles)
  const promptText = buildGroundedEnrichmentPrompt(snapshot, now);
  let enrichment: GeminiEnrichmentPayload | null = null;
  let usedModel = 'espn-statistical';
  let usedGrounding = false;

  for (const model of models) {
    try {
      const response = await postGenerateContent(
        apiKey,
        buildPayloadRequest(promptText, true),
        fetchImpl,
        model,
        timeoutMs
      );
      const rawText = extractTextFromGenerateContent(response);
      const parsed = extractJsonFromText(rawText) as GeminiEnrichmentPayload;
      if (parsed && typeof parsed === 'object') {
        enrichment = parsed;
        usedModel = model;
        usedGrounding = true;
        break;
      }
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      console.warn(
        `[weeklyUpdater] Grounding denemesi başarısız (${model}):`,
        err instanceof Error ? err.message : err
      );
    }
  }

  // Stage 3: Merge live ESPN ground truth + Gemini enrichment strictly
  const standingByTeam = new Map(
    snapshot.standings.map((s) => [normalizeFoldedName(s.team), s])
  );
  const fixtureMap = buildFixtureMapFromSnapshot(snapshot);

  // Build verified matches from ESPN fixtures + optional Gemini match predictions
  const predById = new Map(
    (enrichment?.matchPredictions ?? [])
      .filter((p) => typeof p?.id === 'string')
      .map((p) => [p.id as string, p])
  );

  const matches: NostradamusMatch[] = snapshot.matches.map((fix) => {
    const baseline = buildStatisticalMatchPrediction(fix, standingByTeam);
    const pred = predById.get(fix.id);
    if (!pred) return baseline;

    const rawRes = (pred.predictedResult ?? '').toUpperCase().trim();
    const predictedResult: NostradamusMatch['predictedResult'] =
      rawRes === 'MS 1' || rawRes === 'MS X' || rawRes === 'MS 2'
        ? rawRes
        : baseline.predictedResult;

    const fdrHome =
      typeof pred.fdrHome === 'number' && pred.fdrHome >= 1 && pred.fdrHome <= 5
        ? (Math.round(pred.fdrHome) as 1 | 2 | 3 | 4 | 5)
        : baseline.fdrHome;
    const fdrAway =
      typeof pred.fdrAway === 'number' && pred.fdrAway >= 1 && pred.fdrAway <= 5
        ? (Math.round(pred.fdrAway) as 1 | 2 | 3 | 4 | 5)
        : baseline.fdrAway;

    return {
      ...baseline,
      predictedScore: pred.predictedScore?.trim() || baseline.predictedScore,
      predictedResult,
      confidence:
        typeof pred.confidence === 'number' && Number.isFinite(pred.confidence)
          ? Math.max(35, Math.min(96, Math.round(pred.confidence)))
          : baseline.confidence,
      keyPick: pred.keyPick?.trim() || baseline.keyPick,
      reasoning: pred.reasoning?.trim() || baseline.reasoning,
      fdrHome,
      fdrAway,
    };
  });

  if (matches.length < 6) {
    throw new Error(`ESPN fikstüründen yeterli maç alınamadı (${matches.length}).`);
  }

  // Update fixtureMap with any refined match FDRs
  for (const m of matches) {
    const homeExisting = fixtureMap.get(normalizeFoldedName(m.homeTeam));
    if (homeExisting) homeExisting.fdr = m.fdrHome;
    const awayExisting = fixtureMap.get(normalizeFoldedName(m.awayTeam));
    if (awayExisting) awayExisting.fdr = m.fdrAway;
  }

  // Convert ESPN active candidates to Players (zero non-roster players permitted!)
  const pool: Player[] = snapshot.players
    .filter((c) => !isBlacklistedTeam(c.team))
    .map((c) => candidateToPlayer(c, fixtureMap));

  // Build injury list from ESPN red-card suspensions + Gemini live grounded injuries
  const injuries: InjuryReport[] = [];
  const seenInjuryKeys = new Set<string>();

  for (const c of snapshot.players) {
    if (c.suspendedLastMatchNote) {
      const key = `${normalizeFoldedName(c.team)}|${normalizeFoldedName(c.name)}`;
      seenInjuryKeys.add(key);
      injuries.push({
        playerName: c.name,
        team: c.team,
        status: 'suspended',
        note: c.suspendedLastMatchNote,
      });
    }
  }

  for (const inj of enrichment?.injuries ?? []) {
    const playerName = (inj.playerName || inj.name || '').trim();
    const rawTeam = (inj.team || '').trim();
    if (!playerName || !rawTeam) continue;
    const team = normalizeTurkishTeamName(rawTeam);
    if (isBlacklistedTeam(team)) continue;

    const st = normalizeEnrichmentStatus(inj.status);
    const injuryStatus: InjuryReport['status'] =
      st === 'injured' || st === 'suspended' || st === 'doubtful' ? st : 'injured';
    const note = inj.note?.trim() || 'Güncel sakatlık/ceza raporu';

    const key = `${normalizeFoldedName(team)}|${normalizeFoldedName(playerName)}`;
    if (!seenInjuryKeys.has(key)) {
      seenInjuryKeys.add(key);
      injuries.push({ playerName, team, status: injuryStatus, note });
    }

    for (const p of pool) {
      if (matchesPlayerName(p, playerName, team)) {
        p.status = injuryStatus;
        p.statusNote = note;
      }
    }
  }

  // Apply verified role/status tags from Gemini ONLY to existing active ESPN roster players
  for (const tag of enrichment?.playerTags ?? []) {
    if (!tag.name) continue;
    const target = pool.find((p) => matchesPlayerName(p, tag.name!, tag.team));
    if (!target) continue;

    if (typeof tag.isPenaltyTaker === 'boolean') target.isPenaltyTaker = tag.isPenaltyTaker;
    if (typeof tag.isSetPieceTaker === 'boolean') target.isSetPieceTaker = tag.isSetPieceTaker;
    if (typeof tag.isAttackingDefender === 'boolean') {
      target.isAttackingDefender = tag.isAttackingDefender;
    }
    const tagStatus = normalizeEnrichmentStatus(tag.status);
    if (tagStatus && target.status !== 'injured' && target.status !== 'suspended') {
      target.status = tagStatus;
      if (tag.statusNote) target.statusNote = tag.statusNote;
    }
    if (tag.reason?.trim()) {
      target.customReasons = [tag.reason.trim(), ...(target.customReasons ?? [])].slice(0, 3);
    }
  }

  assertNoBlacklistedPlayers(pool);

  // Optimize 3 genuinely distinct, mathematically valid (<=3/club, <=100M, healthy-only) tactical XIs
  const tacticalSquads = buildThreeTacticalSquads({
    players: pool,
    importedSquads: undefined,
    unlimitedBudget: false,
    includeDoubtful: false,
  });

  const modes: RiskMode[] = ['balanced', 'aggressive', 'all_in'];
  for (const mode of modes) {
    const sq = tacticalSquads[mode];
    if (sq.starters.length !== 11) {
      throw new Error(
        `"${mode}" taktiği için 11 kişilik ilk 11 tamamlanamadı (${sq.starters.length} oyuncu).`
      );
    }
    if (exceedsClubCap(sq)) {
      throw new Error(`"${mode}" taktiği kulüp sınırını (>3) aştı.`);
    }
    assertNoBlacklistedPlayers([...sq.starters, ...sq.bench]);
  }

  // Compute balanced xP snapshot for serialized players
  const serializedPlayers: WeeklyFilePlayer[] = pool.map((p) => {
    const scored = scorePlayer(p, 'balanced');
    return serializePlayer(scored);
  });

  const captainCandidates = deriveTopThreeCaptains(tacticalSquads);

  const payload: WeeklyFilePayload = {
    gameweek,
    weekLabel: `${gameweek}. Hafta · Canlı 2026-27 Analizi`,
    updatedAt: now.toISOString(),
    generatedBy: {
      model: usedModel,
      usedGrounding,
    },
    matches,
    injuries,
    captainCandidates,
    players: serializedPlayers,
    tactics: {
      balanced: serializeTactic(tacticalSquads.balanced, 'balanced'),
      aggressive: serializeTactic(tacticalSquads.aggressive, 'aggressive'),
      all_in: serializeTactic(tacticalSquads.all_in, 'all_in'),
    },
  };

  return { payload, model: usedModel, usedGrounding };
}
