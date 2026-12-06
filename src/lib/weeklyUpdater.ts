import { assertNoBlacklistedPlayers, isBlacklistedTeam } from '@/lib/blacklist';
import { GEMINI_DEEP_RESEARCH_PROMPT } from '@/lib/deepResearchPrompt';
import {
  extractTextFromGenerateContent,
  GenerateContentRequest,
  isAuthError,
  postGenerateContent,
} from '@/lib/geminiSync';
import { parseAndMergeImportedJson } from '@/lib/jsonImporter';
import { buildThreeTacticalSquads, TACTIC_DEFAULTS } from '@/lib/optimizer';
import { buildActivePlayersPool, normalizeFoldedName } from '@/lib/playerPool';
import { DEFAULT_APP_STATE } from '@/lib/storage';
import {
  CaptainCandidate,
  InjuryReport,
  NostradamusMatch,
  Player,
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

Güncel Trendyol Süper Lig puan durumunu, resmi fikstürü, son 5 maç formunu, xG/xGA verilerini ve sakat/cezalı raporlarını Google Search ile doğrulayarak çıktı üret.

${GEMINI_DEEP_RESEARCH_PROMPT}

EK BULUT DOĞRULAMA KURALLARI:
- "matches" alanında o haftanın TÜM 9 Süper Lig maçı eksiksiz bulunmalıdır.
- "players" dizisinde en az 28 farklı oyuncu olmalı (her mevkiden GK, DEF, MID, FWD yeterli alternatifler ve bütçe dostu isimler dahil).
- "tactics" içinde balanced, aggressive ve all_in için 3 farklı taktiksel İlk 11 ver; her biri tam 11 "starters" içermeli, aynı kulüpten en fazla 3 oyuncu seçilmeli ve 100M bütçe dengesi korunmalıdır.
- Amedspor kulübü veya oyuncuları kesinlikle hiçbir alanda yer almamalıdır.
- Yanıtı YALNIZCA ham geçerli JSON nesnesi olarak döndür; öncesinde veya sonrasında açıklama yazma.`;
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

  const tacticalSquads = buildThreeTacticalSquads({
    players: activePlayers,
    importedSquads: nextState.importedSquads,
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

function buildPayloadRequest(promptText: string, useGoogleSearch: boolean): GenerateContentRequest {
  const base: GenerateContentRequest = {
    systemInstruction: {
      parts: [
        {
          text: 'Sen Trendyol Süper Lig ve TFF Fantezi Lig baş veri analistisin. Her zaman yalnızca geçerli, eksiksiz bir JSON nesnesi döndür.',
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
        temperature: 0.25,
      },
    };
  }

  return {
    ...base,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.25,
    },
  };
}

export interface GenerateCloudWeeklyOptions {
  fetchImpl?: typeof fetch;
  models?: readonly string[];
  timeoutMs?: number;
  gameweekHint?: string;
  now?: Date;
}

export async function generateCloudWeeklyJson(
  apiKey: string,
  options: GenerateCloudWeeklyOptions = {}
): Promise<{ payload: WeeklyFilePayload; model: string; usedGrounding: boolean }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const models = options.models ?? CLOUD_GEMINI_MODELS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS;
  const promptText = buildCloudWeeklyPrompt(options.now, options.gameweekHint);
  const generatedAt = (options.now ?? new Date()).toISOString();

  let lastError: unknown;

  // Pass 1: Try Google Search Grounding across preferred models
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
      const payload = validateAndBuildWeeklyOutput(rawText, {
        model,
        usedGrounding: true,
        generatedAt,
      });
      return { payload, model, usedGrounding: true };
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      lastError = err;
    }
  }

  // Pass 2: Fallback without search tool (JSON mode) if grounding failed/blocked
  for (const model of models) {
    try {
      const response = await postGenerateContent(
        apiKey,
        buildPayloadRequest(promptText, false),
        fetchImpl,
        model,
        timeoutMs
      );
      const rawText = extractTextFromGenerateContent(response);
      const payload = validateAndBuildWeeklyOutput(rawText, {
        model,
        usedGrounding: false,
        generatedAt,
      });
      return { payload, model, usedGrounding: false };
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Bulut haftalık JSON üretimi tüm modellerde başarısız oldu.');
}
