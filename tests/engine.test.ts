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
import { parseAndMergeImportedJson } from '../src/lib/jsonImporter';
import { optimizeSquad, STANDARD_BUDGET_LIMIT } from '../src/lib/optimizer';
import { buildActivePlayersPool, normalizeFoldedName } from '../src/lib/playerPool';
import { scorePlayer } from '../src/lib/scoring';
import { DEFAULT_APP_STATE } from '../src/lib/storage';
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
