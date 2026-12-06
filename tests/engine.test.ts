import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CAPTAIN_CANDIDATES,
  DEFAULT_FIXTURE_RADAR_ROWS,
  DEFAULT_INJURIES,
  DEFAULT_NOSTRADAMUS_MATCHES,
  SUPER_LIG_PLAYERS,
} from '../src/data/superLigSeed';
import { assertNoBlacklistedPlayers, isBlacklistedTeam } from '../src/lib/blacklist';
import { buildCardPlan } from '../src/lib/cardPlanner';
import { SAMPLE_DEEP_RESEARCH_JSON } from '../src/lib/deepResearchPrompt';
import {
  buildFixtureMapFromSnapshot,
  candidateToPlayer,
  computeBaselineFdr,
  LiveSuperLigSnapshot,
  normalizeTurkishTeamName,
} from '../src/lib/espnLive';
import {
  buildGenerateContentUrl,
  extractGroundingSourcesFromGenerateContent,
  extractTextFromGenerateContent,
  GEMINI_FALLBACK_MODELS,
  GEMINI_MODEL,
  generateWeeklySyncWithSearchFallback,
  generateWithModelFallback,
  getCachedWorkingModel,
  resetCachedWorkingModel,
} from '../src/lib/geminiSync';
import { parseAndMergeImportedJson, previewImportedJson } from '../src/lib/jsonImporter';
import {
  buildThreeTacticalSquads,
  optimizeSquad,
  STANDARD_BUDGET_LIMIT,
} from '../src/lib/optimizer';
import { buildActivePlayersPool, normalizeFoldedName } from '../src/lib/playerPool';
import { scorePlayer } from '../src/lib/scoring';
import { DEFAULT_APP_STATE } from '../src/lib/storage';
import {
  CLOUD_GEMINI_MODELS,
  generateCloudWeeklyJson,
  validateAndBuildWeeklyOutput,
} from '../src/lib/weeklyUpdater';
import { Player, Position, TeamFixtureRow } from '../src/types/fantasy';

function buildSyntheticTestPool(): Player[] {
  const teams = [
    { team: 'Galatasaray', short: 'GS', fdr: 2 as const },
    { team: 'Fenerbahçe', short: 'FB', fdr: 1 as const },
    { team: 'Beşiktaş', short: 'BJK', fdr: 2 as const },
    { team: 'Trabzonspor', short: 'TS', fdr: 2 as const },
    { team: 'Samsunspor', short: 'SAM', fdr: 3 as const },
    { team: 'Başakşehir', short: 'BŞK', fdr: 3 as const },
    { team: 'Göztepe', short: 'GÖZ', fdr: 4 as const },
    { team: 'Konyaspor', short: 'KON', fdr: 4 as const },
  ];

  const specs: Array<{ pos: Position; count: number; basePrice: number; ownStart: number }> = [
    { pos: 'GK', count: 4, basePrice: 4.0, ownStart: 35 },
    { pos: 'DEF', count: 8, basePrice: 4.2, ownStart: 40 },
    { pos: 'MID', count: 10, basePrice: 4.8, ownStart: 50 },
    { pos: 'FWD', count: 6, basePrice: 5.5, ownStart: 60 },
  ];

  const pool: Player[] = [];
  let idx = 0;
  for (const spec of specs) {
    for (let i = 0; i < spec.count; i++) {
      const club = teams[idx % teams.length];
      const ownership = Math.max(4, spec.ownStart - (spec.count - 1 - i) * 6);
      const price = Math.round((spec.basePrice + i * 0.8) * 10) / 10;
      const tierRatio = spec.count > 1 ? i / (spec.count - 1) : 1;
      pool.push({
        id: `syn-${spec.pos.toLowerCase()}-${i + 1}`,
        name: `Oyuncu ${spec.pos} ${i + 1}`,
        team: club.team,
        teamShort: club.short,
        position: spec.pos,
        price,
        ownership,
        baseGoalsPer90:
          spec.pos === 'FWD'
            ? 0.2 + tierRatio * 0.45
            : spec.pos === 'MID'
              ? 0.12 + tierRatio * 0.3
              : 0.04 + tierRatio * 0.08,
        baseAssistsPer90: spec.pos === 'MID' ? 0.14 + tierRatio * 0.25 : 0.08 + tierRatio * 0.12,
        baseCleanSheetRate: spec.pos === 'GK' || spec.pos === 'DEF' ? 0.28 + tierRatio * 0.2 : 0.15,
        baseSavesPer90: spec.pos === 'GK' ? 2.8 + tierRatio * 1.2 : 0,
        isPenaltyTaker: i === spec.count - 1,
        isSetPieceTaker: i >= spec.count - 2,
        isAttackingDefender: spec.pos === 'DEF' && i >= Math.floor(spec.count / 2),
        status: 'available',
        ceilingRating: Math.round(66 + tierRatio * 28),
        nextFixture: {
          opponent: 'Rakip SK',
          opponentShort: 'RKP',
          isHome: i % 2 === 0,
          fdr: club.fdr,
          opponentConcededLast5: 8,
          opponentCardsLast5: 12,
        },
      });
      idx++;
    }
  }
  return pool;
}

const SYNTHETIC_FIXTURE_ROWS: TeamFixtureRow[] = [
  {
    team: 'Galatasaray',
    teamShort: 'GS',
    isBig4: true,
    fixtures: [
      { gameweek: 14, opponent: 'Eyüpspor', opponentShort: 'EYP', isHome: true, fdr: 2 },
      { gameweek: 15, opponent: 'Sivasspor', opponentShort: 'SVS', isHome: false, fdr: 2 },
      { gameweek: 16, opponent: 'Trabzonspor', opponentShort: 'TS', isHome: true, fdr: 3 },
      { gameweek: 17, opponent: 'Kayserispor', opponentShort: 'KYS', isHome: false, fdr: 2 },
    ],
  },
  {
    team: 'Fenerbahçe',
    teamShort: 'FB',
    isBig4: true,
    fixtures: [
      { gameweek: 14, opponent: 'Gaziantep FK', opponentShort: 'GFK', isHome: true, fdr: 1 },
      { gameweek: 15, opponent: 'Beşiktaş', opponentShort: 'BJK', isHome: false, fdr: 4 },
      { gameweek: 16, opponent: 'Başakşehir', opponentShort: 'BŞK', isHome: true, fdr: 2 },
      { gameweek: 17, opponent: 'Eyüpspor', opponentShort: 'EYP', isHome: false, fdr: 3 },
    ],
  },
];

test('Default seed state starts completely empty with zero static dummy players', () => {
  assert.equal(SUPER_LIG_PLAYERS.length, 0);
  assert.equal(DEFAULT_CAPTAIN_CANDIDATES.length, 0);
  assert.equal(DEFAULT_INJURIES.length, 0);
  assert.equal(DEFAULT_NOSTRADAMUS_MATCHES.length, 0);
  assert.equal(DEFAULT_FIXTURE_RADAR_ROWS.length, 0);
  assert.equal(isBlacklistedTeam('Amedspor'), true);
  assert.equal(isBlacklistedTeam('Amed SFK'), true);
  assert.equal(isBlacklistedTeam('AMED SK'), true);
  assert.equal(isBlacklistedTeam('Amed Sportif Faaliyetler'), true);
  assert.equal(isBlacklistedTeam('Galatasaray'), false);
});

test('optimizeSquad handles empty pool and partial pools gracefully without throwing', () => {
  const emptyResult = optimizeSquad({
    players: [],
    riskMode: 'balanced',
    unlimitedBudget: false,
  });
  assert.equal(emptyResult.starters.length, 0);
  assert.equal(emptyResult.bench.length, 0);
  assert.equal(emptyResult.totalProjectedXP, 0);
  assert.equal(emptyResult.captainId, '');

  const fullSyn = buildSyntheticTestPool();
  const partialPool = [
    ...fullSyn.filter((p) => p.position === 'GK').slice(0, 1),
    ...fullSyn.filter((p) => p.position === 'DEF').slice(0, 2),
    ...fullSyn.filter((p) => p.position === 'MID').slice(0, 2),
    ...fullSyn.filter((p) => p.position === 'FWD').slice(0, 1),
  ];
  const partialResult = optimizeSquad({
    players: partialPool,
    riskMode: 'balanced',
    unlimitedBudget: false,
  });
  assert.equal(partialResult.starters.length, 6);
  assert.ok(partialResult.totalProjectedXP > 0);
});

test('Blacklist hard constraint rejects ultra-cheap overpowered Amedspor players', () => {
  const injectedAmedPlayers: Player[] = [
    {
      id: 'amed-1',
      name: 'Test Yıldız',
      team: 'Amedspor',
      teamShort: 'AMD',
      position: 'FWD',
      price: 1.0,
      ownership: 1,
      baseGoalsPer90: 3.0,
      baseAssistsPer90: 2.0,
      baseCleanSheetRate: 0,
      baseSavesPer90: 0,
      isPenaltyTaker: true,
      isSetPieceTaker: true,
      isAttackingDefender: false,
      status: 'available',
      ceilingRating: 99,
      nextFixture: {
        opponent: 'Hatayspor',
        opponentShort: 'HTY',
        isHome: true,
        fdr: 1,
        opponentConcededLast5: 15,
        opponentCardsLast5: 20,
      },
    },
    {
      id: 'amed-2',
      name: 'Test Stoper',
      team: 'AMED SPORTİF',
      teamShort: 'AMD',
      position: 'DEF',
      price: 1.0,
      ownership: 1,
      baseGoalsPer90: 1.5,
      baseAssistsPer90: 1.0,
      baseCleanSheetRate: 0.9,
      baseSavesPer90: 0,
      isPenaltyTaker: true,
      isSetPieceTaker: true,
      isAttackingDefender: true,
      status: 'available',
      ceilingRating: 99,
      nextFixture: {
        opponent: 'Hatayspor',
        opponentShort: 'HTY',
        isHome: true,
        fdr: 1,
        opponentConcededLast5: 15,
        opponentCardsLast5: 20,
      },
    },
  ];

  const pool = [...buildSyntheticTestPool(), ...injectedAmedPlayers];
  const standard = optimizeSquad({ players: pool, riskMode: 'balanced', unlimitedBudget: false });
  const unlimited = optimizeSquad({ players: pool, riskMode: 'all_in', unlimitedBudget: true });

  assertNoBlacklistedPlayers([...standard.starters, ...standard.bench]);
  assertNoBlacklistedPlayers([...unlimited.starters, ...unlimited.bench]);
});

test('TFF FL scoring prioritizes attacking set-piece defenders and penalty takers', () => {
  const baseDef: Player = {
    id: 'def-plain',
    name: 'Düz Stoper',
    team: 'Konyaspor',
    teamShort: 'KON',
    position: 'DEF',
    price: 4.5,
    ownership: 5,
    baseGoalsPer90: 0.05,
    baseAssistsPer90: 0.05,
    baseCleanSheetRate: 0.35,
    baseSavesPer90: 0,
    isPenaltyTaker: false,
    isSetPieceTaker: false,
    isAttackingDefender: false,
    status: 'available',
    ceilingRating: 70,
    nextFixture: {
      opponent: 'Gaziantep FK',
      opponentShort: 'GFK',
      isHome: true,
      fdr: 2,
      opponentConcededLast5: 9,
      opponentCardsLast5: 14,
    },
  };

  const setPieceAttackingDef: Player = {
    ...baseDef,
    id: 'def-elite',
    name: 'Ofansif Bek',
    baseGoalsPer90: 0.14,
    isPenaltyTaker: true,
    isSetPieceTaker: true,
    isAttackingDefender: true,
  };

  const scoredPlain = scorePlayer(baseDef, 'balanced');
  const scoredElite = scorePlayer(setPieceAttackingDef, 'balanced');

  assert.ok(scoredElite.xP > scoredPlain.xP + 1.5);
  assert.ok(scoredElite.setPieceBonus > 1.2);
});

test('Standard 100M optimizer respects squad quotas, club cap, and budget limit', () => {
  const result = optimizeSquad({
    players: buildSyntheticTestPool(),
    riskMode: 'balanced',
    unlimitedBudget: false,
  });

  const all15 = [...result.starters, ...result.bench];
  assert.equal(result.starters.length, 11);
  assert.equal(result.bench.length, 4);
  assert.equal(all15.length, 15);
  assert.ok(result.totalCost <= STANDARD_BUDGET_LIMIT);

  const posCounts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  const clubCounts = new Map<string, number>();
  for (const p of all15) {
    posCounts[p.position]++;
    clubCounts.set(p.team, (clubCounts.get(p.team) ?? 0) + 1);
  }

  assert.deepEqual(posCounts, { GK: 2, DEF: 5, MID: 5, FWD: 3 });
  for (const [, count] of clubCounts) {
    assert.ok(count <= 3);
  }
});

test('Unlimited budget mode improves or matches standard starter xP and all_in seeks differentials', () => {
  const syntheticPool = buildSyntheticTestPool();
  const standard = optimizeSquad({
    players: syntheticPool,
    riskMode: 'balanced',
    unlimitedBudget: false,
  });
  const unlimited = optimizeSquad({
    players: syntheticPool,
    riskMode: 'balanced',
    unlimitedBudget: true,
  });
  const allIn = optimizeSquad({
    players: syntheticPool,
    riskMode: 'all_in',
    unlimitedBudget: false,
  });

  assert.ok(unlimited.starterXP >= standard.starterXP);
  assert.ok(unlimited.totalCost >= standard.totalCost);

  const avgOwnBalanced =
    standard.starters.reduce((s, p) => s + p.ownership, 0) / standard.starters.length;
  const avgOwnAllIn =
    allIn.starters.reduce((s, p) => s + p.ownership, 0) / allIn.starters.length;

  assert.ok(avgOwnAllIn <= avgOwnBalanced);
});

test('Card planner enforces zero-cash policy and assigns distinct pre-reset weeks', () => {
  const plan = buildCardPlan(
    SYNTHETIC_FIXTURE_ROWS,
    {
      tripleCaptainUsedGw: null,
      unlimitedBudgetUsedGw: null,
      secondHalfResetDone: false,
    },
    14
  );

  assert.ok(plan.tripleCaptainWeek !== null);
  assert.ok(plan.unlimitedBudgetWeek !== null);
  assert.notEqual(plan.tripleCaptainWeek, plan.unlimitedBudgetWeek);
  assert.ok(plan.tripleCaptainWeek < 16);
  assert.ok(plan.unlimitedBudgetWeek < 16);
  assert.equal(/199\s*TL|Satın Al/i.test(plan.headline + ' ' + plan.rationale), false);
});

test('GEMINI_FALLBACK_MODELS order and buildGenerateContentUrl target v1beta endpoint', () => {
  assert.deepEqual(GEMINI_FALLBACK_MODELS, [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
  ]);
  const url = buildGenerateContentUrl('test-key+123');
  assert.equal(
    url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=test-key%2B123'
  );
});

test('generateWithModelFallback skips 429, 503, and timeout errors, caches working model, and tries it first next time', async () => {
  resetCachedWorkingModel();
  const seenModels: string[] = [];

  const mockFetch: typeof fetch = async (url) => {
    const u = String(url);
    const match = u.match(/\/models\/([^:]+):generateContent/);
    const model = match ? match[1] : '';
    seenModels.push(model);

    if (model === 'gemini-3.5-flash-lite') {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }), {
        status: 429,
      });
    }
    if (model === 'gemini-3.1-flash-lite') {
      return new Response(JSON.stringify({ error: { code: 503, message: 'High demand' } }), {
        status: 503,
      });
    }
    if (model === 'gemini-flash-lite-latest') {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"userRank":1}' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const first = await generateWithModelFallback(
    'key',
    { contents: [{ parts: [{ text: 'analyze' }] }] },
    { fetchImpl: mockFetch, timeoutMs: 5000 }
  );

  assert.deepEqual(seenModels, [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
  ]);
  assert.equal(first.model, 'gemini-3.8-flash');
  assert.equal(getCachedWorkingModel(), 'gemini-3.8-flash');

  // Second request must try cachedWorkingModel ('gemini-3.8-flash') first
  seenModels.length = 0;
  const second = await generateWithModelFallback(
    'key',
    { contents: [{ parts: [{ text: 'analyze again' }] }] },
    { fetchImpl: mockFetch, timeoutMs: 5000 }
  );

  assert.deepEqual(seenModels, ['gemini-3.8-flash']);
  assert.equal(second.model, 'gemini-3.8-flash');
  assert.equal(second.fallbackNote, undefined);
});

test('Weekly sync tries googleSearch first, strips tools on 429/400, falls back across models on 429/503, and caches winner', async () => {
  // Case 1: 429/400 strips tools and succeeds on first model
  for (const statusCode of [429, 400]) {
    resetCachedWorkingModel();
    const sentPayloads: Array<Record<string, unknown>> = [];
    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sentPayloads.push(body);
      if ('tools' in body) {
        return new Response(
          JSON.stringify({ error: { code: statusCode, message: `Error ${statusCode}` } }),
          { status: statusCode, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await generateWeeklySyncWithSearchFallback(
      'key',
      (useGoogleSearch) => ({
        contents: [{ parts: [{ text: 'prompt' }] }],
        ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
      }),
      mockFetch
    );

    assert.equal(sentPayloads.length, 2);
    assert.deepEqual(sentPayloads[0].tools, [{ googleSearch: {} }]);
    assert.equal('tools' in sentPayloads[1], false);
    assert.equal(result.model, GEMINI_MODEL);
    assert.equal(result.usedGrounding, false);
    assert.equal(getCachedWorkingModel(), GEMINI_MODEL);
    assert.ok(result.fallbackNote?.includes(GEMINI_MODEL));
  }

  // Case 2: 503 on first model falls back through list to gemini-flash-lite-latest and caches it
  resetCachedWorkingModel();
  const visited: string[] = [];
  const mockFetch503: typeof fetch = async (url, init) => {
    const match = String(url).match(/\/models\/([^:]+):generateContent/);
    const model = match ? match[1] : '';
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    visited.push(`${model}:${'tools' in body ? 'search' : 'std'}`);

    if (model === 'gemini-3.5-flash-lite') {
      return new Response(JSON.stringify({ error: { code: 503, message: 'High demand' } }), {
        status: 503,
      });
    }
    if (model === 'gemini-3.1-flash-lite') {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota limit' } }), {
        status: 429,
      });
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res503 = await generateWeeklySyncWithSearchFallback(
    'key',
    (useGoogleSearch) => ({
      contents: [{ parts: [{ text: 'prompt' }] }],
      ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
    }),
    mockFetch503
  );

  assert.deepEqual(visited, [
    'gemini-3.5-flash-lite:search',
    'gemini-3.1-flash-lite:std',
    'gemini-flash-lite-latest:std',
  ]);
  assert.equal(res503.model, 'gemini-flash-lite-latest');
  assert.equal(res503.usedGrounding, false);
  assert.equal(getCachedWorkingModel(), 'gemini-flash-lite-latest');
});

test('Weekly sync immediately throws on 401 auth errors without fallback retries', async () => {
  resetCachedWorkingModel();
  let callCount = 0;
  const mockFetch: typeof fetch = async () => {
    callCount++;
    return new Response(
      JSON.stringify({ error: { code: 401, message: 'API_KEY_INVALID' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  };

  await assert.rejects(
    () =>
      generateWeeklySyncWithSearchFallback(
        'bad-key',
        (useGoogleSearch) => ({
          contents: [{ parts: [{ text: 'prompt' }] }],
          ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
        }),
        mockFetch
      ),
    /API_KEY_INVALID/
  );
  assert.equal(callCount, 1);
});

test('extractTextFromGenerateContent skips thought parts and extracts grounding citations', () => {
  const response = {
    candidates: [
      {
        content: {
          parts: [
            { text: 'internal reasoning...', thought: true },
            { text: '{"gameweek":14}' },
          ],
        },
        groundingMetadata: {
          groundingChunks: [
            { web: { uri: 'https://tff.org/fikstur', title: 'TFF Fikstür' } },
            { web: { uri: 'https://tff.org/fikstur', title: 'Duplicate' } },
          ],
        },
      },
    ],
  };

  assert.equal(extractTextFromGenerateContent(response), '{"gameweek":14}');
  assert.deepEqual(extractGroundingSourcesFromGenerateContent(response), [
    { title: 'TFF Fikstür', url: 'https://tff.org/fikstur' },
  ]);
});

test('parseAndMergeImportedJson updates captains, injuries, matches, squads, and card radar from fenced JSON', () => {
  const rawJson = `\`\`\`json
  {
    "gameweek": 15,
    "weekLabel": "15. Hafta JSON Seti",
    "captainCandidates": [
      {
        "playerName": "Victor Osimhen",
        "team": "Galatasaray",
        "position": "FWD",
        "tier": "Banko",
        "opponent": "Sivasspor (D)",
        "xP": 10.2,
        "ownership": 64,
        "rationale": "Penaltıcı ve yüksek xG."
      },
      {
        "playerName": "Yasaklı Oyuncu",
        "team": "Amedspor",
        "position": "FWD",
        "tier": "Sürpriz",
        "opponent": "Test",
        "xP": 15
      }
    ],
    "injuries": [
      { "playerName": "Mauro Icardi", "team": "Galatasaray", "status": "sakat", "note": "Kadro dışı" },
      { "playerName": "Test Amed", "team": "Amed SK", "status": "injured", "note": "Filtrelenmeli" }
    ],
    "matches": [
      {
        "id": "m-15-1",
        "homeTeam": "Sivasspor",
        "awayTeam": "Galatasaray",
        "kickoff": "Pazar 16:00",
        "predictedScore": "1 - 3",
        "predictedResult": "MS 2",
        "confidence": 82,
        "keyPick": "Osimhen Gol",
        "reasoning": "Hücum gücü yüksek.",
        "fdrHome": 5,
        "fdrAway": 2
      }
    ],
    "playerUpdates": [
      { "name": "Victor Osimhen", "team": "Galatasaray", "xP": 10.2 }
    ],
    "squads": {
      "balanced": {
        "formation": "4-4-2",
        "starters": [
          { "name": "Fernando Muslera", "team": "Galatasaray", "position": "GK", "price": 5.5, "xP": 6.1 },
          { "name": "Davinson Sánchez", "team": "Galatasaray", "position": "DEF", "price": 6.0, "xP": 6.5 },
          { "name": "Jayden Oosterwolde", "team": "Fenerbahçe", "position": "DEF", "price": 5.5, "xP": 6.0 },
          { "name": "Jonas Svensson", "team": "Beşiktaş", "position": "DEF", "price": 5.0, "xP": 5.8 },
          { "name": "Pedro Malheiro", "team": "Trabzonspor", "position": "DEF", "price": 5.0, "xP": 5.9 },
          { "name": "Dušan Tadić", "team": "Fenerbahçe", "position": "MID", "price": 8.5, "xP": 9.4 },
          { "name": "Sebastian Szymański", "team": "Fenerbahçe", "position": "MID", "price": 7.5, "xP": 8.0 },
          { "name": "Rafa Silva", "team": "Beşiktaş", "position": "MID", "price": 8.0, "xP": 8.2 },
          { "name": "Edin Višća", "team": "Trabzonspor", "position": "MID", "price": 6.5, "xP": 6.8 },
          { "name": "Victor Osimhen", "team": "Galatasaray", "position": "FWD", "price": 10.5, "xP": 10.2 },
          { "name": "Simon Banza", "team": "Trabzonspor", "position": "FWD", "price": 7.5, "xP": 7.6 }
        ],
        "bench": [
          { "name": "Mert Günok", "team": "Beşiktaş", "position": "GK", "price": 4.5, "xP": 4.5 },
          { "name": "Zeki Yavru", "team": "Samsunspor", "position": "DEF", "price": 4.0, "xP": 4.2 },
          { "name": "Olivier Ntcham", "team": "Samsunspor", "position": "MID", "price": 5.0, "xP": 5.1 },
          { "name": "Krzysztof Piątek", "team": "Başakşehir", "position": "FWD", "price": 6.0, "xP": 5.5 }
        ],
        "captainId": "Victor Osimhen"
      }
    },
    "fixtureRadarRows": [
      {
        "team": "Galatasaray",
        "teamShort": "GS",
        "isBig4": true,
        "fixtures": [{ "gameweek": 15, "opponent": "Sivasspor", "opponentShort": "SVS", "isHome": false, "fdr": 2 }]
      }
    ],
    "cardPlan": {
      "tripleCaptainWeek": 15,
      "headline": "15. haftada x3 Osimhen zamanı"
    }
  }
  \`\`\``;

  const { nextState, updatedSections } = parseAndMergeImportedJson(rawJson, DEFAULT_APP_STATE);

  assert.equal(nextState.weeklySync.gameweek, 15);
  assert.equal(nextState.weeklySync.usedModel, 'Manuel JSON');
  assert.equal(nextState.weeklySync.captainCandidates.length, 1);
  assert.equal(nextState.weeklySync.captainCandidates[0].x2Points, 20.4);
  assert.equal(nextState.weeklySync.captainCandidates[0].x3Points, 30.6);
  assert.equal(nextState.weeklySync.injuries.length, 1);
  assert.equal(nextState.weeklySync.injuries[0].status, 'injured');
  assert.equal(nextState.weeklySync.matches.length, 1);
  assert.equal(nextState.weeklySync.fixtureRadarRows?.length, 1);
  assert.equal(nextState.importedPlayerOverrides?.[0]?.xP, 10.2);
  assert.equal(nextState.importedSquads?.balanced?.starters.length, 11);
  assert.equal(nextState.importedSquads?.balanced?.bench.length, 4);
  assert.equal(nextState.importedSquads?.balanced?.totalProjectedXP, 90.7);
  assert.equal(nextState.importedCardPlan?.tripleCaptainWeek, 15);
  assert.ok(updatedSections.includes('Haftanın 3 Kaptan Adayı'));
  assert.ok(updatedSections.includes('Sakat & Cezalı Radarı'));
  assert.ok(updatedSections.includes('Kart & Fikstür Radarı'));
});

test('parseAndMergeImportedJson preserves existing sections on partial JSON and throws on invalid JSON', () => {
  const partialJson = JSON.stringify({
    injuries: [{ playerName: 'Test Sakat', team: 'Fenerbahçe', status: 'doubtful', note: 'Hafif ağrı' }],
  });

  const { nextState } = parseAndMergeImportedJson(partialJson, DEFAULT_APP_STATE);
  assert.equal(nextState.weeklySync.injuries.length, 1);
  assert.equal(
    nextState.weeklySync.matches.length,
    DEFAULT_APP_STATE.weeklySync.matches.length
  );
  assert.equal(
    nextState.weeklySync.captainCandidates.length,
    DEFAULT_APP_STATE.weeklySync.captainCandidates.length
  );
  assert.deepEqual(nextState.cardInventory, DEFAULT_APP_STATE.cardInventory);

  assert.throws(() => parseAndMergeImportedJson('{bozuk json', DEFAULT_APP_STATE));
  assert.throws(() => parseAndMergeImportedJson('{"unknown": 123}', DEFAULT_APP_STATE));
});

test('scorePlayer applies xPOverride while differentiating risk modes', () => {
  const basePlayer: Player = {
    ...buildSyntheticTestPool()[0],
    xPOverride: 9.5,
  };
  const balanced = scorePlayer(basePlayer, 'balanced');
  const allIn = scorePlayer(basePlayer, 'all_in');
  assert.equal(balanced.xP, 9.5);
  assert.equal(allIn.xP, 9.5);
  assert.notEqual(balanced.adjustedScore, allIn.adjustedScore);
});

test('Imported players build pool cleanly from scratch and trigger valid 100M / quota / club-cap recalculation', () => {
  const syntheticBase = buildSyntheticTestPool();
  const basePlayerUpdates = syntheticBase.map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    pos: p.position,
    cost: p.price,
    ownership: p.ownership,
    xP: 5.0,
  }));

  const importPayload = JSON.stringify({
    gameweek: 15,
    matches: [
      {
        homeTeam: 'Fenerbahçe',
        awayTeam: 'Kasımpaşa',
        predictedScore: '3 - 0',
        predictedResult: 'MS 1',
        fdrHome: 1,
        fdrAway: 5,
      },
    ],
    injuries: [
      { playerName: 'Oyuncu FWD 1', team: 'Galatasaray', status: 'sakat', note: 'Sakatlandı' },
    ],
    playerUpdates: [
      ...basePlayerUpdates,
      { name: 'Dušan Vlahović', team: 'Fenerbahçe', pos: 'FWD', cost: 9.0, xP: 11.4, nextFixture: 'Kasımpaşa (E)' },
      { name: 'Muhammed Salah', team: 'Gaziantep FK', pos: 'MID', cost: 8.2, xP: 12.1 },
      { name: 'Leroy Sané', team: 'Beşiktaş', xP: 10.6, cost: 8.0 },
      { name: 'André Onana', team: 'Trabzonspor', pos: 'GK', cost: 5.0, xP: 8.4 },
      { name: 'Yasaklı Yıldız', team: 'Amedspor', pos: 'FWD', cost: 1.0, xP: 99.0 },
    ],
  });

  const { nextState } = parseAndMergeImportedJson(importPayload, DEFAULT_APP_STATE);
  assert.equal(nextState.importedSquads, undefined);

  // Build strictly from empty basePlayers (no static database)
  const pool = buildActivePlayersPool({
    basePlayers: [],
    matches: nextState.weeklySync.matches,
    injuries: nextState.weeklySync.injuries,
    playerOverrides: nextState.importedPlayerOverrides,
    captainCandidates: nextState.weeklySync.captainCandidates,
  });

  assertNoBlacklistedPlayers(pool);
  const foldedNames = new Set(pool.map((p) => normalizeFoldedName(p.name)));
  assert.ok(foldedNames.has('dusan vlahovic'));
  assert.ok(foldedNames.has('muhammed salah'));
  assert.ok(foldedNames.has('leroy sane'));
  assert.ok(foldedNames.has('andre onana'));

  const vlahovic = pool.find((p) => normalizeFoldedName(p.name) === 'dusan vlahovic');
  assert.equal(vlahovic?.nextFixture.opponent, 'Kasımpaşa');
  assert.equal(vlahovic?.nextFixture.isHome, true);
  assert.equal(vlahovic?.nextFixture.fdr, 1);

  for (const mode of ['balanced', 'aggressive', 'all_in'] as const) {
    const result = optimizeSquad({
      players: pool,
      riskMode: mode,
      unlimitedBudget: false,
      includeDoubtful: false,
    });

    const all15 = [...result.starters, ...result.bench];
    assert.equal(result.starters.length, 11);
    assert.equal(result.bench.length, 4);
    assert.ok(result.totalCost <= STANDARD_BUDGET_LIMIT);
    assertNoBlacklistedPlayers(all15);

    const posCounts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    const clubCounts = new Map<string, number>();
    for (const p of all15) {
      posCounts[p.position]++;
      clubCounts.set(p.team, (clubCounts.get(p.team) ?? 0) + 1);
      assert.notEqual(normalizeFoldedName(p.name), 'oyuncu fwd 1');
    }

    assert.deepEqual(posCounts, { GK: 2, DEF: 5, MID: 5, FWD: 3 });
    for (const [, cnt] of clubCounts) {
      assert.ok(cnt <= 3);
    }

    const starterFolded = new Set(result.starters.map((p) => normalizeFoldedName(p.name)));
    assert.ok(starterFolded.has('muhammed salah'));
    assert.ok(starterFolded.has('dusan vlahovic'));
    assert.ok(starterFolded.has('andre onana'));
  }
});

test('Sequential JSON imports strictly replace playerUpdates, captainCandidates, and injuries instead of merging', () => {
  const firstJson = JSON.stringify({
    gameweek: 14,
    captainCandidates: [
      { playerName: 'Eski Kaptan', team: 'Galatasaray', position: 'FWD', tier: 'Banko', opponent: 'X', xP: 9.0 },
    ],
    injuries: [{ playerName: 'Eski Sakat', team: 'Fenerbahçe', status: 'injured', note: 'Eski' }],
    playerUpdates: [
      { name: 'Eski Oyuncu', team: 'Galatasaray', pos: 'MID', cost: 7.0, xP: 8.5 },
    ],
  });

  const { nextState: stateAfterFirst } = parseAndMergeImportedJson(firstJson, DEFAULT_APP_STATE);

  const secondJson = JSON.stringify({
    gameweek: 15,
    captainCandidates: [
      { playerName: 'Yeni Kaptan', team: 'Beşiktaş', position: 'MID', tier: 'Banko', opponent: 'Y', xP: 10.1 },
    ],
    injuries: [{ playerName: 'Yeni Sakat', team: 'Trabzonspor', status: 'suspended', note: 'Yeni' }],
    playerUpdates: [
      { name: 'Yeni Oyuncu', team: 'Beşiktaş', pos: 'FWD', cost: 8.0, xP: 9.7 },
    ],
  });

  const { nextState: stateAfterSecond } = parseAndMergeImportedJson(secondJson, stateAfterFirst);

  assert.equal(stateAfterSecond.weeklySync.captainCandidates.length, 1);
  assert.equal(stateAfterSecond.weeklySync.captainCandidates[0].playerName, 'Yeni Kaptan');
  assert.equal(stateAfterSecond.weeklySync.injuries.length, 1);
  assert.equal(stateAfterSecond.weeklySync.injuries[0].playerName, 'Yeni Sakat');
  assert.equal(stateAfterSecond.importedPlayerOverrides?.length, 1);
  assert.equal(stateAfterSecond.importedPlayerOverrides?.[0].name, 'Yeni Oyuncu');

  const pool = buildActivePlayersPool({
    basePlayers: [],
    matches: stateAfterSecond.weeklySync.matches,
    injuries: stateAfterSecond.weeklySync.injuries,
    playerOverrides: stateAfterSecond.importedPlayerOverrides,
    captainCandidates: stateAfterSecond.weeklySync.captainCandidates,
  });

  assert.equal(pool.length, 1);
  assert.equal(pool[0].name, 'Yeni Oyuncu');
});

test('Diacritic-insensitive matching updates player override cleanly within active pool', () => {
  const basePlayer = buildSyntheticTestPool().find((p) => p.position === 'MID')!;
  const accentedPlayer: Player = { ...basePlayer, name: 'Dušan Tadić' };

  const { nextState } = parseAndMergeImportedJson(
    JSON.stringify({
      playerUpdates: [{ name: 'Dusan Tadic', team: accentedPlayer.team, xP: 11.1, cost: 8.8 }],
    }),
    DEFAULT_APP_STATE
  );

  const pool = buildActivePlayersPool({
    basePlayers: [accentedPlayer],
    matches: nextState.weeklySync.matches,
    injuries: nextState.weeklySync.injuries,
    playerOverrides: nextState.importedPlayerOverrides,
  });

  assert.equal(pool.length, 1);
  assert.equal(pool[0].xPOverride, 11.1);
  assert.equal(pool[0].price, 8.8);
});

test('SAMPLE_DEEP_RESEARCH_JSON parses cleanly with 9 matches, 3 distinct tactical XIs, and zero Amedspor', () => {
  const preview = previewImportedJson(SAMPLE_DEEP_RESEARCH_JSON);
  assert.equal(preview.ok, true);
  if (preview.ok) {
    assert.equal(preview.summary.gameweek, 15);
    assert.equal(preview.summary.matchCount, 9);
    assert.equal(preview.summary.tacticCount, 3);
  }

  const { nextState } = parseAndMergeImportedJson(SAMPLE_DEEP_RESEARCH_JSON, DEFAULT_APP_STATE);
  assert.equal(nextState.weeklySync.matches.length, 9);
  assert.equal(nextState.weeklySync.captainCandidates.length, 3);

  const squads = buildThreeTacticalSquads({
    players: [],
    importedSquads: nextState.importedSquads,
    unlimitedBudget: false,
  });

  for (const mode of ['balanced', 'aggressive', 'all_in'] as const) {
    assert.equal(squads[mode].starters.length, 11);
    assertNoBlacklistedPlayers([...squads[mode].starters, ...squads[mode].bench]);
  }
  assert.equal(squads.balanced.formation, '4-4-2');
  assert.equal(squads.aggressive.formation, '3-4-3');
  assert.equal(squads.all_in.formation, '3-5-2');
  assert.notEqual(squads.balanced.captainId, squads.all_in.captainId);
});

test('Importing tactics as an array with 11 starters and 0 bench players succeeds and enriches fixtures', () => {
  const arrayTacticsJson = JSON.stringify({
    gameweek: 16,
    matches: [
      { homeTeam: 'Galatasaray', awayTeam: 'Eyüpspor', predictedScore: '3 - 1', confidence: '%82' },
      { homeTeam: 'Fenerbahçe', awayTeam: 'Konyaspor', predictedScore: '2 - 0', confidence: 0.78 },
    ],
    tactics: [
      {
        mode: 'balanced',
        name: 'Özel Dengeli 11',
        summary: 'Test özeti',
        formation: '4-4-2',
        captain: 'Victor Osimhen',
        starters: [
          { name: 'Fernando Muslera', team: 'Galatasaray', position: 'KALECI', price: 5.5, xP: 6.2 },
          { name: 'Davinson Sánchez', team: 'Galatasaray', position: 'DEFANS', price: 6.0, xP: 6.6 },
          { name: 'Ferdi Kadıoğlu', team: 'Fenerbahçe', position: 'DEF', price: 6.0, xP: 6.4 },
          { name: 'Jonas Svensson', team: 'Beşiktaş', position: 'DEF', price: 5.0, xP: 5.6 },
          { name: 'Pedro Malheiro', team: 'Trabzonspor', position: 'DEF', price: 5.2, xP: 5.9 },
          { name: 'Dušan Tadić', team: 'Fenerbahçe', position: 'ORTA SAHA', price: 8.5, xP: 9.1 },
          { name: 'Gabriel Sara', team: 'Galatasaray', position: 'MID', price: 7.5, xP: 8.3 },
          { name: 'Rafa Silva', team: 'Beşiktaş', position: 'MID', price: 8.2, xP: 8.4 },
          { name: 'Edin Višća', team: 'Trabzonspor', position: 'MID', price: 6.8, xP: 7.2 },
          { name: 'Victor Osimhen', team: 'Galatasaray', position: 'FORVET', price: 11.0, xP: 10.5 },
          { name: 'Simon Banza', team: 'Trabzonspor', position: 'FWD', price: 8.0, xP: 8.1 },
        ],
      },
    ],
  });

  const { nextState } = parseAndMergeImportedJson(arrayTacticsJson, DEFAULT_APP_STATE);
  const balanced = nextState.importedSquads?.balanced;
  assert.ok(balanced);
  assert.equal(balanced.starters.length, 11);
  assert.equal(balanced.bench.length, 0);
  assert.equal(balanced.tacticName, 'Özel Dengeli 11');
  assert.equal(balanced.tacticSummary, 'Test özeti');
  assert.equal(balanced.warnings?.length, 1); // GS has 4 players -> non-blocking warning
  const gsGk = balanced.starters.find((p) => p.name === 'Fernando Muslera');
  assert.equal(gsGk?.nextFixture.opponent, 'Eyüpspor');
  assert.equal(gsGk?.nextFixture.isHome, true);
  assert.equal(nextState.weeklySync.captainCandidates.length, 3);
  assert.equal(nextState.weeklySync.captainCandidates[0].playerName, 'Victor Osimhen');
});

test('Player pool WITHOUT tactics and WITHOUT ownership produces 3 distinct Starting 11s', () => {
  const poolJson = JSON.stringify({
    gameweek: 17,
    players: [
      { name: 'Fernando Muslera', team: 'Galatasaray', pos: 'GK', price: 5.5, xP: 6.5 },
      { name: 'Okan Kocuk', team: 'Samsunspor', pos: 'GK', price: 4.5, xP: 6.2 },
      { name: 'Uğurcan Çakır', team: 'Trabzonspor', pos: 'GK', price: 5.0, xP: 6.0 },
      { name: 'Davinson Sánchez', team: 'Galatasaray', pos: 'DEF', price: 6.0, xP: 6.9, isAttackingDefender: true },
      { name: 'Ferdi Kadıoğlu', team: 'Fenerbahçe', pos: 'DEF', price: 6.0, xP: 6.7, isAttackingDefender: true },
      { name: 'Jonas Svensson', team: 'Beşiktaş', pos: 'DEF', price: 5.0, xP: 5.8 },
      { name: 'Eren Elmalı', team: 'Trabzonspor', pos: 'DEF', price: 4.8, xP: 5.6 },
      { name: 'Zeki Yavru', team: 'Samsunspor', pos: 'DEF', price: 4.4, xP: 6.1, ceilingRating: 88, isSetPieceTaker: true, isAttackingDefender: true },
      { name: 'Guilherme', team: 'Konyaspor', pos: 'DEF', price: 4.5, xP: 5.9, ceilingRating: 85, isSetPieceTaker: true, isAttackingDefender: true },
      { name: 'Dušan Tadić', team: 'Fenerbahçe', pos: 'MID', price: 8.5, xP: 9.2, ceilingRating: 90, isPenaltyTaker: true },
      { name: 'Rafa Silva', team: 'Beşiktaş', pos: 'MID', price: 8.2, xP: 8.6, ceilingRating: 89 },
      { name: 'Gabriel Sara', team: 'Galatasaray', pos: 'MID', price: 7.5, xP: 8.3, ceilingRating: 87 },
      { name: 'Carlo Holse', team: 'Samsunspor', pos: 'MID', price: 6.0, xP: 8.5, ceilingRating: 93 },
      { name: 'Alexandru Maxim', team: 'Gaziantep FK', pos: 'MID', price: 5.6, xP: 7.8, ceilingRating: 90, isPenaltyTaker: true },
      { name: 'Edin Višća', team: 'Trabzonspor', pos: 'MID', price: 6.8, xP: 7.4, ceilingRating: 84 },
      { name: 'Victor Osimhen', team: 'Galatasaray', pos: 'FWD', price: 11.0, xP: 10.4, ceilingRating: 95, isPenaltyTaker: true },
      { name: 'Youssef En-Nesyri', team: 'Fenerbahçe', pos: 'FWD', price: 8.8, xP: 8.7, ceilingRating: 91 },
      { name: 'Rômulo', team: 'Göztepe', pos: 'FWD', price: 6.2, xP: 9.1, ceilingRating: 94, isPenaltyTaker: true },
      { name: 'Rey Manaj', team: 'Sivasspor', pos: 'FWD', price: 6.4, xP: 8.1, ceilingRating: 90, isPenaltyTaker: true },
    ],
  });

  const { nextState } = parseAndMergeImportedJson(poolJson, DEFAULT_APP_STATE);
  const pool = buildActivePlayersPool({
    basePlayers: [],
    matches: nextState.weeklySync.matches,
    injuries: nextState.weeklySync.injuries,
    playerOverrides: nextState.importedPlayerOverrides,
  });

  const squads = buildThreeTacticalSquads({
    players: pool,
    importedSquads: nextState.importedSquads,
    unlimitedBudget: false,
  });

  assert.equal(squads.balanced.starters.length, 11);
  assert.equal(squads.aggressive.starters.length, 11);
  assert.equal(squads.all_in.starters.length, 11);

  const balancedSet = new Set(squads.balanced.starters.map((p) => p.name));
  const allInDiffs = squads.all_in.starters.filter((p) => !balancedSet.has(p.name)).length;
  assert.ok(allInDiffs >= 1);
  assert.notEqual(squads.balanced.captainId, squads.all_in.captainId);
});

test('Partial pool of 14 expensive players still builds valid 11-player Starting XIs', () => {
  const expensivePool: Player[] = [
    ...buildSyntheticTestPool()
      .filter((p) => p.position === 'GK')
      .slice(0, 1)
      .map((p) => ({ ...p, price: 8.0 })),
    ...buildSyntheticTestPool()
      .filter((p) => p.position === 'DEF')
      .slice(0, 5)
      .map((p) => ({ ...p, price: 9.0 })),
    ...buildSyntheticTestPool()
      .filter((p) => p.position === 'MID')
      .slice(0, 5)
      .map((p) => ({ ...p, price: 10.0 })),
    ...buildSyntheticTestPool()
      .filter((p) => p.position === 'FWD')
      .slice(0, 3)
      .map((p) => ({ ...p, price: 11.0 })),
  ];

  const result = optimizeSquad({
    players: expensivePool,
    riskMode: 'balanced',
    unlimitedBudget: false,
  });

  assert.equal(result.starters.length, 11);
  assert.equal(result.starters.filter((p) => p.position === 'GK').length, 1);
  assertNoBlacklistedPlayers([...result.starters, ...result.bench]);
});

test('Forgiving match prediction parsing supports Turkish keys, inferred result, % confidence, and inferred FDR', () => {
  const trJson = JSON.stringify({
    hafta: 18,
    haftalikFikstur: [
      {
        evSahibi: 'Fenerbahçe',
        deplasman: 'Sivasspor',
        saat: 'Pazar 19:00',
        skor: '3 - 1',
        guven: '%80',
        oneri: 'Tadić Gol',
        analiz: 'İç sahada net favori.',
      },
      {
        ev: 'Göztepe',
        dep: 'Konyaspor',
        tahminiSkor: '1 - 1',
        guvenOrani: 0.62,
      },
    ],
  });

  const { nextState } = parseAndMergeImportedJson(trJson, DEFAULT_APP_STATE);
  assert.equal(nextState.weeklySync.gameweek, 18);
  assert.equal(nextState.weeklySync.matches.length, 2);
  assert.equal(nextState.weeklySync.matches[0].predictedResult, 'MS 1');
  assert.equal(nextState.weeklySync.matches[0].confidence, 80);
  assert.equal(nextState.weeklySync.matches[0].fdrHome, 1);
  assert.equal(nextState.weeklySync.matches[0].fdrAway, 5);
  assert.equal(nextState.weeklySync.matches[1].predictedResult, 'MS X');
  assert.equal(nextState.weeklySync.matches[1].confidence, 62);
  assert.equal(nextState.weeklySync.matches[1].fdrHome, 3);
});

test('validateAndBuildWeeklyOutput produces valid WeeklyFilePayload and round-trips through importer', () => {
  const payload = validateAndBuildWeeklyOutput(SAMPLE_DEEP_RESEARCH_JSON, {
    model: 'gemini-3.8-flash',
    usedGrounding: true,
    generatedAt: '2026-12-06T14:00:00.000Z',
  });

  assert.equal(payload.gameweek, 15);
  assert.equal(payload.matches.length, 9);
  assert.equal(payload.generatedBy.model, 'gemini-3.8-flash');
  assert.equal(payload.generatedBy.usedGrounding, true);
  assert.equal(payload.tactics.balanced.starters.length, 11);
  assert.equal(payload.tactics.aggressive.starters.length, 11);
  assert.equal(payload.tactics.all_in.starters.length, 11);
  assertNoBlacklistedPlayers(payload.players);

  const reimported = parseAndMergeImportedJson(JSON.stringify(payload), DEFAULT_APP_STATE);
  assert.equal(reimported.nextState.weeklySync.matches.length, 9);
  assert.equal(reimported.nextState.importedSquads?.balanced?.starters.length, 11);
  assert.equal(reimported.nextState.importedSquads?.aggressive?.starters.length, 11);
  assert.equal(reimported.nextState.importedSquads?.all_in?.starters.length, 11);
});

test('validateAndBuildWeeklyOutput rejects incomplete matches or pools that cannot form 11 starters', () => {
  const tooFewMatches = JSON.stringify({
    gameweek: 15,
    matches: [
      { homeTeam: 'Galatasaray', awayTeam: 'Kasımpaşa', predictedScore: '2 - 0' },
    ],
    players: [],
  });
  assert.throws(() => validateAndBuildWeeklyOutput(tooFewMatches), /Yetersiz maç tahmini/);

  const tooFewPlayers = JSON.stringify({
    gameweek: 15,
    matches: Array.from({ length: 9 }, (_, i) => ({
      id: `m-${i + 1}`,
      homeTeam: `Takım A${i}`,
      awayTeam: `Takım B${i}`,
      predictedScore: '1 - 0',
    })),
    players: [
      { name: 'Tek Kaleci', team: 'Galatasaray', pos: 'GK', price: 5.0, xP: 6.0 },
    ],
  });
  assert.throws(() => validateAndBuildWeeklyOutput(tooFewPlayers), /11 kişilik ilk 11 tamamlanamadı/);
});

function buildMockEspnSnapshot(): LiveSuperLigSnapshot {
  const syn = buildSyntheticTestPool();
  const clubs = [
    { team: 'Galatasaray', short: 'GS', rank: 1, gp: 14, w: 11, d: 2, l: 1, gf: 33, ga: 19, pts: 35 },
    { team: 'Trabzonspor', short: 'TS', rank: 2, gp: 14, w: 10, d: 1, l: 3, gf: 31, ga: 11, pts: 31 },
    { team: 'Beşiktaş', short: 'BJK', rank: 3, gp: 14, w: 8, d: 2, l: 4, gf: 34, ga: 17, pts: 26 },
    { team: 'Fenerbahçe', short: 'FB', rank: 4, gp: 14, w: 7, d: 3, l: 4, gf: 36, ga: 14, pts: 24 },
    { team: 'Başakşehir', short: 'BŞK', rank: 5, gp: 14, w: 7, d: 3, l: 4, gf: 30, ga: 22, pts: 24 },
    { team: 'Samsunspor', short: 'SAM', rank: 6, gp: 13, w: 5, d: 3, l: 5, gf: 18, ga: 19, pts: 18 },
    { team: 'Göztepe', short: 'GÖZ', rank: 7, gp: 13, w: 5, d: 3, l: 5, gf: 23, ga: 20, pts: 18 },
    { team: 'Konyaspor', short: 'KON', rank: 8, gp: 14, w: 4, d: 2, l: 8, gf: 12, ga: 19, pts: 14 },
  ];

  const players = syn.map((p, i) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    teamShort: p.teamShort,
    position: p.position,
    appearances: 12,
    subIns: 1,
    goals: p.position === 'FWD' ? 6 : p.position === 'MID' ? 4 : 1,
    assists: 3,
    shotsOnTarget: 10,
    saves: p.position === 'GK' ? 35 : 0,
    goalsConceded: 12,
    yellowCards: 2,
    redCards: 0,
    startedLastMatch: true,
    playedLastMatch: true,
    price: p.price,
    ownership: p.ownership,
    baseGoalsPer90: p.baseGoalsPer90,
    baseAssistsPer90: p.baseAssistsPer90,
    baseCleanSheetRate: p.baseCleanSheetRate,
    baseSavesPer90: p.baseSavesPer90,
    ceilingRating: p.ceilingRating,
    isAttackingDefender: p.isAttackingDefender,
    isPenaltyTaker: p.isPenaltyTaker,
    isSetPieceTaker: p.isSetPieceTaker,
    ...(i === 0 ? {} : {}),
  }));

  // Add an injured star candidate (Victor Osimhen) who should be excluded when Gemini marks him injured
  players.push({
    id: 'espn-osi',
    name: 'Victor Osimhen',
    team: 'Galatasaray',
    teamShort: 'GS',
    position: 'FWD',
    appearances: 8,
    subIns: 1,
    goals: 9,
    assists: 3,
    shotsOnTarget: 25,
    saves: 0,
    goalsConceded: 5,
    yellowCards: 1,
    redCards: 0,
    startedLastMatch: false,
    playedLastMatch: false,
    price: 10.5,
    ownership: 60,
    baseGoalsPer90: 0.95,
    baseAssistsPer90: 0.35,
    baseCleanSheetRate: 0.2,
    baseSavesPer90: 0,
    ceilingRating: 97,
    isAttackingDefender: false,
    isPenaltyTaker: true,
    isSetPieceTaker: false,
  });

  const matches = [
    { id: 'm1', homeTeam: 'Galatasaray', awayTeam: 'Konyaspor', homeShort: 'GS', awayShort: 'KON', dateIso: '2026-12-12T16:00Z', kickoff: 'Cumartesi 19:00', fdrHome: 1 as const, fdrAway: 5 as const },
    { id: 'm2', homeTeam: 'Fenerbahçe', awayTeam: 'Trabzonspor', homeShort: 'FB', awayShort: 'TS', dateIso: '2026-12-13T16:00Z', kickoff: 'Pazar 19:00', fdrHome: 3 as const, fdrAway: 4 as const },
    { id: 'm3', homeTeam: 'Beşiktaş', awayTeam: 'Samsunspor', homeShort: 'BJK', awayShort: 'SAM', dateIso: '2026-12-13T13:00Z', kickoff: 'Pazar 16:00', fdrHome: 2 as const, fdrAway: 4 as const },
    { id: 'm4', homeTeam: 'Göztepe', awayTeam: 'Başakşehir', homeShort: 'GÖZ', awayShort: 'BŞK', dateIso: '2026-12-12T13:00Z', kickoff: 'Cumartesi 16:00', fdrHome: 3 as const, fdrAway: 3 as const },
    { id: 'm5', homeTeam: 'Gaziantep FK', awayTeam: 'Eyüpspor', homeShort: 'GFK', awayShort: 'EYP', dateIso: '2026-12-12T10:30Z', kickoff: 'Cumartesi 13:30', fdrHome: 2 as const, fdrAway: 3 as const },
    { id: 'm6', homeTeam: 'Kocaelispor', awayTeam: 'Gençlerbirliği', homeShort: 'KOC', awayShort: 'GEN', dateIso: '2026-12-13T10:30Z', kickoff: 'Pazar 13:30', fdrHome: 2 as const, fdrAway: 4 as const },
    { id: 'm7', homeTeam: 'Çaykur Rizespor', awayTeam: 'Alanyaspor', homeShort: 'RİZ', awayShort: 'ALA', dateIso: '2026-12-14T17:00Z', kickoff: 'Pazartesi 20:00', fdrHome: 2 as const, fdrAway: 3 as const },
  ];

  return {
    gameweek: 15,
    seasonLabel: '2026-27 Turkish Super Lig',
    standings: clubs.map((c) => ({
      team: c.team,
      teamShort: c.short,
      rank: c.rank,
      gamesPlayed: c.gp,
      wins: c.w,
      draws: c.d,
      losses: c.l,
      goalsFor: c.gf,
      goalsAgainst: c.ga,
      points: c.pts,
    })),
    matches,
    allUpcomingFixtures: matches,
    players,
    fetchedAt: '2026-12-06T20:00:00.000Z',
  };
}

test('espnLive normalizes Turkish clubs, computes baseline FDR, and flags missed/suspended players', () => {
  assert.equal(normalizeTurkishTeamName('Besiktas'), 'Beşiktaş');
  assert.equal(normalizeTurkishTeamName('Istanbul Basaksehir'), 'Başakşehir');
  assert.equal(normalizeTurkishTeamName('Erzurum BB'), 'Erzurumspor FK');

  const snap = buildMockEspnSnapshot();
  assert.equal(computeBaselineFdr(snap.standings[0], snap.standings[7], true), 1);

  const fm = buildFixtureMapFromSnapshot(snap);
  const missedPlayer = candidateToPlayer(
    { ...snap.players[0], missedLastMatch: true },
    fm
  );
  assert.equal(missedPlayer.status, 'doubtful');

  const redCardPlayer = candidateToPlayer(
    { ...snap.players[0], suspendedLastMatchNote: 'Kırmızı kart cezalı' },
    fm
  );
  assert.equal(redCardPlayer.status, 'suspended');
});

test('validateAndBuildWeeklyOutput sanitizes tactics violating 3-player club cap', () => {
  const syn = buildSyntheticTestPool();
  // Create a tactic with 5 Galatasaray players -> must be rebuilt to <= 3 per club
  const fiveGsStarters = [
    { name: 'GS GK', team: 'Galatasaray', position: 'GK', price: 5.0, xP: 6.0 },
    { name: 'GS DEF 1', team: 'Galatasaray', position: 'DEF', price: 5.0, xP: 6.0 },
    { name: 'GS DEF 2', team: 'Galatasaray', position: 'DEF', price: 5.0, xP: 6.0 },
    { name: 'GS MID 1', team: 'Galatasaray', position: 'MID', price: 6.0, xP: 7.0 },
    { name: 'GS FWD 1', team: 'Galatasaray', position: 'FWD', price: 8.0, xP: 9.0 },
    ...syn.filter((p) => p.team !== 'Galatasaray').slice(0, 6).map((p) => ({
      name: p.name,
      team: p.team,
      position: p.position,
      price: p.price,
      xP: 6.5,
    })),
  ];

  const badClubCapJson = JSON.stringify({
    gameweek: 15,
    matches: buildMockEspnSnapshot().matches.map((m) => ({
      id: m.id,
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      predictedScore: '2 - 1',
    })),
    players: syn.map((p) => ({
      name: p.name,
      team: p.team,
      position: p.position,
      price: p.price,
      ownership: p.ownership,
      xP: 6.5,
    })),
    tactics: {
      balanced: {
        formation: '4-4-2',
        starters: fiveGsStarters,
      },
    },
  });

  const payload = validateAndBuildWeeklyOutput(badClubCapJson);
  for (const mode of ['balanced', 'aggressive', 'all_in'] as const) {
    const clubCounts = new Map<string, number>();
    for (const p of [...payload.tactics[mode].starters, ...payload.tactics[mode].bench]) {
      clubCounts.set(p.team, (clubCounts.get(p.team) ?? 0) + 1);
    }
    for (const [, cnt] of clubCounts) {
      assert.ok(cnt <= 3, `Expected <= 3 players per club in ${mode}, got ${cnt}`);
    }
  }
});

test('generateCloudWeeklyJson merges live ESPN snapshot with Gemini Search grounding, excludes injured/departed players, and aborts on 401', async () => {
  const snapshot = buildMockEspnSnapshot();
  const enrichmentResponse = JSON.stringify({
    injuries: [
      { playerName: 'Victor Osimhen', team: 'Galatasaray', status: 'injured', note: 'Diz ameliyatı' },
    ],
    matchPredictions: [
      {
        id: 'm1',
        predictedScore: '3 - 0',
        predictedResult: 'MS 1',
        confidence: 88,
        keyPick: 'GS Clean Sheet',
        reasoning: 'İç sahada net favori.',
        fdrHome: 1,
        fdrAway: 5,
      },
    ],
    playerTags: [
      { name: 'Oyuncu FWD 6', team: 'Galatasaray', isPenaltyTaker: true, reason: 'Penaltıcı' },
    ],
  });

  const visited: string[] = [];
  const mockFetch: typeof fetch = async (url, init) => {
    const match = String(url).match(/\/models\/([^:]+):generateContent/);
    const model = match ? match[1] : '';
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    visited.push(`${model}:${'tools' in body ? 'search' : 'std'}`);

    if (model === CLOUD_GEMINI_MODELS[0]) {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota' } }), {
        status: 429,
      });
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: enrichmentResponse }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res = await generateCloudWeeklyJson('valid-key', {
    fetchImpl: mockFetch,
    timeoutMs: 5000,
    snapshot,
  });

  assert.deepEqual(visited, [
    `${CLOUD_GEMINI_MODELS[0]}:search`,
    `${CLOUD_GEMINI_MODELS[1]}:search`,
  ]);
  assert.equal(res.model, CLOUD_GEMINI_MODELS[1]);
  assert.equal(res.usedGrounding, true);
  assert.equal(res.payload.gameweek, 15);
  assert.equal(res.payload.matches.length, 7);
  assert.equal(res.payload.matches[0].predictedScore, '3 - 0');
  assert.equal(res.payload.injuries.some((i) => i.playerName === 'Victor Osimhen'), true);

  for (const mode of ['balanced', 'aggressive', 'all_in'] as const) {
    const starters = res.payload.tactics[mode].starters;
    assert.equal(starters.length, 11);
    assert.equal(starters.some((p) => p.name === 'Victor Osimhen'), false);
    assert.equal(starters.some((p) => p.name === 'Fernando Muslera'), false);
    const clubCounts = new Map<string, number>();
    for (const p of [...starters, ...res.payload.tactics[mode].bench]) {
      clubCounts.set(p.team, (clubCounts.get(p.team) ?? 0) + 1);
    }
    for (const [, cnt] of clubCounts) {
      assert.ok(cnt <= 3);
    }
  }

  let authCalls = 0;
  const authFailFetch: typeof fetch = async () => {
    authCalls++;
    return new Response(JSON.stringify({ error: { code: 401, message: 'API_KEY_INVALID' } }), {
      status: 401,
    });
  };

  await assert.rejects(
    () =>
      generateCloudWeeklyJson('bad-key', {
        fetchImpl: authFailFetch,
        timeoutMs: 5000,
        snapshot,
      }),
    /API_KEY_INVALID/
  );
  assert.equal(authCalls, 1);
});
