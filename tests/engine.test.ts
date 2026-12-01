import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FIXTURE_RADAR_ROWS, SUPER_LIG_PLAYERS } from '../src/data/superLigSeed';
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
import { optimizeSquad, STANDARD_BUDGET_LIMIT } from '../src/lib/optimizer';
import { scorePlayer } from '../src/lib/scoring';
import { Player } from '../src/types/fantasy';

test('Seed dataset strictly excludes all Amedspor variants', () => {
  assertNoBlacklistedPlayers(SUPER_LIG_PLAYERS);
  assert.equal(isBlacklistedTeam('Amedspor'), true);
  assert.equal(isBlacklistedTeam('AMED SK'), true);
  assert.equal(isBlacklistedTeam('Amed Sportif Faaliyetler'), true);
  assert.equal(isBlacklistedTeam('Galatasaray'), false);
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

  const pool = [...SUPER_LIG_PLAYERS, ...injectedAmedPlayers];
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
    players: SUPER_LIG_PLAYERS,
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
  const standard = optimizeSquad({
    players: SUPER_LIG_PLAYERS,
    riskMode: 'balanced',
    unlimitedBudget: false,
  });
  const unlimited = optimizeSquad({
    players: SUPER_LIG_PLAYERS,
    riskMode: 'balanced',
    unlimitedBudget: true,
  });
  const allIn = optimizeSquad({
    players: SUPER_LIG_PLAYERS,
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
    DEFAULT_FIXTURE_RADAR_ROWS,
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
