import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FIXTURE_RADAR_ROWS, SUPER_LIG_PLAYERS } from '../src/data/superLigSeed';
import { assertNoBlacklistedPlayers, isBlacklistedTeam } from '../src/lib/blacklist';
import { buildCardPlan } from '../src/lib/cardPlanner';
import {
  buildWeeklySyncAttempts,
  FALLBACK_WEEKLY_MODEL,
  PRIMARY_WEEKLY_MODEL,
  runWeeklySyncWithFallback,
  SECONDARY_WEEKLY_MODEL,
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

test('Weekly sync default mode starts with gemini-3.5-flash-lite without grounding and falls back through gemini-3.1-flash-lite and gemini-3.6-flash on 429', async () => {
  const attempts = buildWeeklySyncAttempts(false);
  assert.deepEqual(attempts, [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
    { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
    { model: FALLBACK_WEEKLY_MODEL, useGrounding: false },
  ]);

  const seen: Array<{ model: string; useGrounding: boolean }> = [];
  const res = await runWeeklySyncWithFallback(false, async (attempt) => {
    seen.push(attempt);
    if (attempt.model === PRIMARY_WEEKLY_MODEL || attempt.model === SECONDARY_WEEKLY_MODEL) {
      const err = new Error('429 RESOURCE_EXHAUSTED quota exceeded');
      (err as Error & { status?: number }).status = 429;
      throw err;
    }
    return { output_text: '{"ok":true}' };
  });

  assert.deepEqual(seen, [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
    { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
    { model: FALLBACK_WEEKLY_MODEL, useGrounding: false },
  ]);
  assert.equal(res.model, FALLBACK_WEEKLY_MODEL);
  assert.equal(res.usedGrounding, false);
  assert.ok(res.fallbackNote?.includes(FALLBACK_WEEKLY_MODEL));
});

test('Weekly sync grounding mode strips google_search on 429 (limit: 0) and falls back through secondary and tertiary models if needed', async () => {
  // Case 1: grounding fails with 429 limit: 0 -> succeeds on primary model without grounding
  const seen1: Array<{ model: string; useGrounding: boolean }> = [];
  const res1 = await runWeeklySyncWithFallback(true, async (attempt) => {
    seen1.push(attempt);
    if (attempt.useGrounding) {
      const err = new Error('429 Quota exceeded for google_search_grounding, limit: 0');
      (err as Error & { status?: number }).status = 429;
      throw err;
    }
    return { output_text: '{"ok":true}' };
  });

  assert.deepEqual(seen1, [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: true },
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
  ]);
  assert.equal(res1.model, PRIMARY_WEEKLY_MODEL);
  assert.equal(res1.usedGrounding, false);
  assert.ok(res1.fallbackNote?.includes('grounding'));

  // Case 2: grounding and primary fail -> succeeds on gemini-3.1-flash-lite without grounding
  const seen2: Array<{ model: string; useGrounding: boolean }> = [];
  const res2 = await runWeeklySyncWithFallback(true, async (attempt) => {
    seen2.push(attempt);
    if (attempt.useGrounding || attempt.model === PRIMARY_WEEKLY_MODEL) {
      const err = new Error('429 Too Many Requests');
      (err as Error & { status?: number }).status = 429;
      throw err;
    }
    return { output_text: '{"ok":true}' };
  });

  assert.deepEqual(seen2, [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: true },
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
    { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
  ]);
  assert.equal(res2.model, SECONDARY_WEEKLY_MODEL);
  assert.equal(res2.usedGrounding, false);
  assert.ok(res2.fallbackNote?.includes(SECONDARY_WEEKLY_MODEL));

  // Case 3: grounding, primary, and secondary fail -> succeeds on gemini-3.6-flash without grounding
  const seen3: Array<{ model: string; useGrounding: boolean }> = [];
  const res3 = await runWeeklySyncWithFallback(true, async (attempt) => {
    seen3.push(attempt);
    if (
      attempt.useGrounding ||
      attempt.model === PRIMARY_WEEKLY_MODEL ||
      attempt.model === SECONDARY_WEEKLY_MODEL
    ) {
      const err = new Error('429 Too Many Requests');
      (err as Error & { status?: number }).status = 429;
      throw err;
    }
    return { output_text: '{"ok":true}' };
  });

  assert.deepEqual(seen3, [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: true },
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
    { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
    { model: FALLBACK_WEEKLY_MODEL, useGrounding: false },
  ]);
  assert.equal(res3.model, FALLBACK_WEEKLY_MODEL);
  assert.equal(res3.usedGrounding, false);
  assert.ok(res3.fallbackNote?.includes(FALLBACK_WEEKLY_MODEL));
});

test('Weekly sync immediately throws on 401 auth errors without fallback retries', async () => {
  let callCount = 0;
  await assert.rejects(
    () =>
      runWeeklySyncWithFallback(true, async () => {
        callCount++;
        const err = new Error('API_KEY_INVALID');
        (err as Error & { status?: number }).status = 401;
        throw err;
      }),
    /API_KEY_INVALID/
  );
  assert.equal(callCount, 1);
});
