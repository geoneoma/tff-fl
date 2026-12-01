import { filterBlacklistedPlayers } from '@/lib/blacklist';
import { scorePlayer } from '@/lib/scoring';
import {
  Formation,
  Player,
  Position,
  RiskMode,
  ScoredPlayer,
  SquadResult,
} from '@/types/fantasy';

export const STANDARD_BUDGET_LIMIT = 100.0;
export const MAX_PLAYERS_PER_CLUB = 3;

export const SQUAD_QUOTAS: Record<Position, number> = {
  GK: 2,
  DEF: 5,
  MID: 5,
  FWD: 3,
};

const VALID_FORMATIONS: { name: Formation; DEF: number; MID: number; FWD: number }[] = [
  { name: '3-4-3', DEF: 3, MID: 4, FWD: 3 },
  { name: '3-5-2', DEF: 3, MID: 5, FWD: 2 },
  { name: '4-3-3', DEF: 4, MID: 3, FWD: 3 },
  { name: '4-4-2', DEF: 4, MID: 4, FWD: 2 },
  { name: '4-5-1', DEF: 4, MID: 5, FWD: 1 },
  { name: '5-3-2', DEF: 5, MID: 3, FWD: 2 },
  { name: '5-4-1', DEF: 5, MID: 4, FWD: 1 },
];

export interface OptimizeSquadOptions {
  players: Player[];
  riskMode: RiskMode;
  unlimitedBudget: boolean;
  includeDoubtful?: boolean;
  lockedCaptainId?: string | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function countClubs(squad: ScoredPlayer[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of squad) {
    counts.set(p.team, (counts.get(p.team) ?? 0) + 1);
  }
  return counts;
}

function canAddClub(clubCounts: Map<string, number>, team: string, ignoreTeam?: string): boolean {
  if (team === ignoreTeam) return true;
  return (clubCounts.get(team) ?? 0) < MAX_PLAYERS_PER_CLUB;
}

function selectBestLineup(
  squad: ScoredPlayer[],
  riskMode: RiskMode
): { formation: Formation; starters: ScoredPlayer[]; bench: ScoredPlayer[]; lineupObjective: number } {
  const gks = squad.filter((p) => p.position === 'GK').sort((a, b) => b.adjustedScore - a.adjustedScore);
  const defs = squad.filter((p) => p.position === 'DEF').sort((a, b) => b.adjustedScore - a.adjustedScore);
  const mids = squad.filter((p) => p.position === 'MID').sort((a, b) => b.adjustedScore - a.adjustedScore);
  const fwds = squad.filter((p) => p.position === 'FWD').sort((a, b) => b.adjustedScore - a.adjustedScore);

  const starterGk = gks[0];
  const benchGk = gks[1];

  let bestFormation: Formation = '3-4-3';
  let bestStarters: ScoredPlayer[] = [];
  let bestBenchOutfield: ScoredPlayer[] = [];
  let bestObjective = -Infinity;

  for (const fmt of VALID_FORMATIONS) {
    const pickedDefs = defs.slice(0, fmt.DEF);
    const pickedMids = mids.slice(0, fmt.MID);
    const pickedFwds = fwds.slice(0, fmt.FWD);

    if (
      pickedDefs.length < fmt.DEF ||
      pickedMids.length < fmt.MID ||
      pickedFwds.length < fmt.FWD
    ) {
      continue;
    }

    const starters = [starterGk, ...pickedDefs, ...pickedMids, ...pickedFwds];
    const starterIds = new Set(starters.map((p) => p.id));
    const benchOutfield = squad
      .filter((p) => p.position !== 'GK' && !starterIds.has(p.id))
      .sort((a, b) => b.adjustedScore - a.adjustedScore);

    let objective = starters.reduce((sum, p) => sum + p.adjustedScore, 0);
    // Subtle tactical tie-breaker for aggressive double-forward / attacking-back formations
    if (riskMode === 'aggressive' && fmt.FWD >= 2) {
      objective += 0.15;
    }
    if (riskMode === 'all_in' && fmt.FWD === 3) {
      objective += 0.2;
    }

    if (objective > bestObjective) {
      bestObjective = objective;
      bestFormation = fmt.name;
      bestStarters = starters;
      bestBenchOutfield = benchOutfield;
    }
  }

  if (bestStarters.length === 0 && squad.length > 0) {
    const pickedStarters: ScoredPlayer[] = [];
    if (starterGk) pickedStarters.push(starterGk);

    const outfield = squad
      .filter((p) => p.position !== 'GK')
      .sort((a, b) => b.adjustedScore - a.adjustedScore);
    for (const p of outfield) {
      if (pickedStarters.length >= 11) break;
      pickedStarters.push(p);
    }

    const starterIds = new Set(pickedStarters.map((p) => p.id));
    const remainingBench = squad
      .filter((p) => !starterIds.has(p.id))
      .sort((a, b) => b.adjustedScore - a.adjustedScore);

    const defCount = pickedStarters.filter((p) => p.position === 'DEF').length;
    const midCount = pickedStarters.filter((p) => p.position === 'MID').length;
    const fwdCount = pickedStarters.filter((p) => p.position === 'FWD').length;
    const inferred = `${defCount}-${midCount}-${fwdCount}` as Formation;
    const fallbackFormation = VALID_FORMATIONS.some((f) => f.name === inferred)
      ? inferred
      : '4-4-2';

    return {
      formation: fallbackFormation,
      starters: pickedStarters,
      bench: remainingBench,
      lineupObjective: pickedStarters.reduce((sum, p) => sum + p.adjustedScore, 0),
    };
  }

  return {
    formation: bestFormation,
    starters: bestStarters,
    bench: [benchGk, ...bestBenchOutfield].filter((p): p is ScoredPlayer => Boolean(p)),
    lineupObjective: bestObjective,
  };
}

function evaluateSquadObjective(squad: ScoredPlayer[], riskMode: RiskMode): number {
  const { lineupObjective, bench } = selectBestLineup(squad, riskMode);
  const benchSupport = bench.reduce((sum, p) => sum + p.adjustedScore * 0.12, 0);
  return lineupObjective + benchSupport;
}

function buildCheapestFeasibleSquad(pool: ScoredPlayer[]): ScoredPlayer[] {
  const positions: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
  const selected: ScoredPlayer[] = [];
  const clubCounts = new Map<string, number>();

  for (const pos of positions) {
    const quota = SQUAD_QUOTAS[pos];
    const candidates = pool
      .filter((p) => p.position === pos)
      .sort((a, b) => a.price - b.price || b.adjustedScore - a.adjustedScore);

    for (const candidate of candidates) {
      if (selected.filter((p) => p.position === pos).length >= quota) break;
      if (!canAddClub(clubCounts, candidate.team)) continue;
      selected.push(candidate);
      clubCounts.set(candidate.team, (clubCounts.get(candidate.team) ?? 0) + 1);
    }
  }

  if (selected.length !== 15) {
    throw new Error('Yeterli uygun oyuncu bulunamadı (15 kişilik kadro tamamlanamadı).');
  }

  return selected;
}

function buildUnlimitedSquad(pool: ScoredPlayer[], riskMode: RiskMode): ScoredPlayer[] {
  const positions: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
  const selected: ScoredPlayer[] = [];
  const clubCounts = new Map<string, number>();

  // Fill position-by-position starting with highest-impact outfield roles
  const order: Position[] = ['FWD', 'MID', 'DEF', 'GK'];
  for (const pos of order) {
    const quota = SQUAD_QUOTAS[pos];
    const candidates = pool
      .filter((p) => p.position === pos)
      .sort((a, b) => b.adjustedScore - a.adjustedScore || b.xP - a.xP);

    for (const candidate of candidates) {
      if (selected.filter((p) => p.position === pos).length >= quota) break;
      if (!canAddClub(clubCounts, candidate.team)) continue;
      selected.push(candidate);
      clubCounts.set(candidate.team, (clubCounts.get(candidate.team) ?? 0) + 1);
    }
  }

  // Local 1-swap polish across available pool
  let improved = true;
  let iterations = 0;
  while (improved && iterations < 40) {
    improved = false;
    iterations++;
    const currentObj = evaluateSquadObjective(selected, riskMode);
    const selectedIds = new Set(selected.map((p) => p.id));
    const counts = countClubs(selected);

    for (let i = 0; i < selected.length; i++) {
      const current = selected[i];
      const candidates = pool.filter(
        (p) =>
          p.position === current.position &&
          !selectedIds.has(p.id) &&
          canAddClub(counts, p.team, current.team)
      );

      let bestReplacement: ScoredPlayer | null = null;
      let bestScore = currentObj;

      for (const cand of candidates) {
        const trial = [...selected];
        trial[i] = cand;
        const trialObj = evaluateSquadObjective(trial, riskMode);
        if (trialObj > bestScore + 0.001) {
          bestScore = trialObj;
          bestReplacement = cand;
        }
      }

      if (bestReplacement) {
        selected[i] = bestReplacement;
        improved = true;
        break;
      }
    }
  }

  // Re-order canonically GK, DEF, MID, FWD
  const posRank: Record<Position, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  return selected.sort(
    (a, b) => posRank[a.position] - posRank[b.position] || b.adjustedScore - a.adjustedScore
  );
}

function buildBudgetSquad(pool: ScoredPlayer[], riskMode: RiskMode): ScoredPlayer[] {
  let squad = buildCheapestFeasibleSquad(pool);
  let totalCost = round1(squad.reduce((sum, p) => sum + p.price, 0));

  if (totalCost > STANDARD_BUDGET_LIMIT) {
    throw new Error('100M bütçe sınırı içinde başlangıç kadrosu kurulamadı.');
  }

  // Phase 1: Greedy high-efficiency upgrades within budget
  let improved = true;
  let guard = 0;
  while (improved && guard < 120) {
    improved = false;
    guard++;
    const currentObj = evaluateSquadObjective(squad, riskMode);
    const selectedIds = new Set(squad.map((p) => p.id));
    const counts = countClubs(squad);
    const remaining = round1(STANDARD_BUDGET_LIMIT - totalCost);

    let bestIdx = -1;
    let bestCand: ScoredPlayer | null = null;
    let bestGainMetric = 0;

    for (let i = 0; i < squad.length; i++) {
      const current = squad[i];
      for (const cand of pool) {
        if (cand.position !== current.position || selectedIds.has(cand.id)) continue;
        const deltaCost = round1(cand.price - current.price);
        if (deltaCost > remaining + 0.001) continue;
        if (!canAddClub(counts, cand.team, current.team)) continue;

        const trial = [...squad];
        trial[i] = cand;
        const deltaObj = evaluateSquadObjective(trial, riskMode) - currentObj;
        if (deltaObj <= 0.01) continue;

        // Favor value-efficient steps early, pure gain when budget is low
        const metric = deltaCost <= 0 ? deltaObj * 10 : deltaObj / Math.max(0.4, deltaCost);
        if (metric > bestGainMetric) {
          bestGainMetric = metric;
          bestIdx = i;
          bestCand = cand;
        }
      }
    }

    if (bestIdx !== -1 && bestCand) {
      squad[bestIdx] = bestCand;
      totalCost = round1(squad.reduce((sum, p) => sum + p.price, 0));
      improved = true;
    }
  }

  // Phase 2: Pure objective 1-swap polish within remaining budget
  improved = true;
  guard = 0;
  while (improved && guard < 60) {
    improved = false;
    guard++;
    const currentObj = evaluateSquadObjective(squad, riskMode);
    const selectedIds = new Set(squad.map((p) => p.id));
    const counts = countClubs(squad);
    const remaining = round1(STANDARD_BUDGET_LIMIT - totalCost);

    let bestIdx = -1;
    let bestCand: ScoredPlayer | null = null;
    let bestObj = currentObj;

    for (let i = 0; i < squad.length; i++) {
      const current = squad[i];
      for (const cand of pool) {
        if (cand.position !== current.position || selectedIds.has(cand.id)) continue;
        const deltaCost = round1(cand.price - current.price);
        if (deltaCost > remaining + 0.001) continue;
        if (!canAddClub(counts, cand.team, current.team)) continue;

        const trial = [...squad];
        trial[i] = cand;
        const trialObj = evaluateSquadObjective(trial, riskMode);
        if (trialObj > bestObj + 0.01) {
          bestObj = trialObj;
          bestIdx = i;
          bestCand = cand;
        }
      }
    }

    if (bestIdx !== -1 && bestCand) {
      squad[bestIdx] = bestCand;
      totalCost = round1(squad.reduce((sum, p) => sum + p.price, 0));
      improved = true;
    }
  }

  // Phase 3: Cross-slot trade-off (downgrade a bench/lower slot to fund a superstar starter upgrade)
  improved = true;
  guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard++;
    const currentObj = evaluateSquadObjective(squad, riskMode);
    const selectedIds = new Set(squad.map((p) => p.id));
    const remaining = round1(STANDARD_BUDGET_LIMIT - totalCost);

    const { bench } = selectBestLineup(squad, riskMode);
    const benchIds = new Set(bench.map((b) => b.id));

    let bestPair: { downIdx: number; downCand: ScoredPlayer; upIdx: number; upCand: ScoredPlayer } | null = null;
    let bestObj = currentObj;

    for (let downIdx = 0; downIdx < squad.length; downIdx++) {
      const downPlayer = squad[downIdx];
      if (!benchIds.has(downPlayer.id)) continue;

      const cheaperCands = pool.filter(
        (c) => c.position === downPlayer.position && !selectedIds.has(c.id) && c.price < downPlayer.price
      );

      for (const downCand of cheaperCands.slice(0, 3)) {
        const freedBudget = round1(remaining + (downPlayer.price - downCand.price));

        for (let upIdx = 0; upIdx < squad.length; upIdx++) {
          if (upIdx === downIdx) continue;
          const upPlayer = squad[upIdx];

          for (const upCand of pool) {
            if (
              upCand.position !== upPlayer.position ||
              selectedIds.has(upCand.id) ||
              upCand.id === downCand.id
            ) {
              continue;
            }
            if (round1(upCand.price - upPlayer.price) > freedBudget + 0.001) continue;

            const trial = [...squad];
            trial[downIdx] = downCand;
            trial[upIdx] = upCand;
            const counts = countClubs(trial);
            if ([...counts.values()].some((cnt) => cnt > MAX_PLAYERS_PER_CLUB)) continue;

            const trialObj = evaluateSquadObjective(trial, riskMode);
            if (trialObj > bestObj + 0.05) {
              bestObj = trialObj;
              bestPair = { downIdx, downCand, upIdx, upCand };
            }
          }
        }
      }
    }

    if (bestPair) {
      squad[bestPair.downIdx] = bestPair.downCand;
      squad[bestPair.upIdx] = bestPair.upCand;
      totalCost = round1(squad.reduce((sum, p) => sum + p.price, 0));
      improved = true;
    }
  }

  return squad;
}

function buildBestPartialSquad(
  pool: ScoredPlayer[],
  riskMode: RiskMode,
  unlimitedBudget: boolean
): ScoredPlayer[] {
  const sorted = [...pool].sort((a, b) =>
    unlimitedBudget
      ? b.adjustedScore - a.adjustedScore || a.price - b.price
      : b.adjustedScore - a.adjustedScore || a.price - b.price
  );

  const selected: ScoredPlayer[] = [];
  const posCounts: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  const clubCounts = new Map<string, number>();
  let totalCost = 0;

  for (const cand of sorted) {
    if (selected.length >= 15) break;
    if (posCounts[cand.position] >= SQUAD_QUOTAS[cand.position]) continue;
    if (!canAddClub(clubCounts, cand.team)) continue;
    if (!unlimitedBudget && round1(totalCost + cand.price) > STANDARD_BUDGET_LIMIT + 0.001) {
      continue;
    }
    selected.push(cand);
    posCounts[cand.position]++;
    clubCounts.set(cand.team, (clubCounts.get(cand.team) ?? 0) + 1);
    totalCost = round1(totalCost + cand.price);
  }

  const posRank: Record<Position, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  return selected.sort(
    (a, b) => posRank[a.position] - posRank[b.position] || b.adjustedScore - a.adjustedScore
  );
}

function selectCaptainAndVice(
  starters: ScoredPlayer[],
  riskMode: RiskMode,
  lockedCaptainId?: string | null
): { captain?: ScoredPlayer; viceCaptain?: ScoredPlayer } {
  if (starters.length === 0) {
    return { captain: undefined, viceCaptain: undefined };
  }

  const rankCaptain = (p: ScoredPlayer): number => {
    if (riskMode === 'balanced') {
      return p.xP + (p.ownership / 100) * 1.1;
    }
    if (riskMode === 'aggressive') {
      return p.xP + ((p.ceilingRating - 70) / 30) * 1.2 + (p.ownership < 35 ? 0.55 : 0);
    }
    // all_in: hunt low-ownership high-ceiling differential captain
    const diffEdge = ((100 - p.ownership) / 100) * 2.4;
    const ceilingEdge = ((p.ceilingRating - 70) / 30) * 1.8;
    const chalkPenalty = p.ownership >= 40 ? 2.1 : 0;
    return p.xP + diffEdge + ceilingEdge - chalkPenalty;
  };

  const sorted = [...starters].sort((a, b) => rankCaptain(b) - rankCaptain(a));
  const locked = lockedCaptainId ? starters.find((p) => p.id === lockedCaptainId) : undefined;
  const captain = locked ?? sorted[0];
  const viceCaptain = sorted.find((p) => p.id !== captain.id) ?? sorted[0];
  return { captain, viceCaptain };
}

/**
 * Optimizes the 15-man TFF FL squad (2 GK, 5 DEF, 5 MID, 3 FWD), starting XI formation,
 * and captaincy while enforcing the Amedspor blacklist and optional 100M budget limit.
 * Gracefully handles empty or partial pools when no static seed database is present.
 */
export function optimizeSquad(options: OptimizeSquadOptions): SquadResult {
  const { players, riskMode, unlimitedBudget, includeDoubtful = false, lockedCaptainId } = options;

  const cleanPlayers = filterBlacklistedPlayers(players).filter((p) => {
    if (p.status === 'injured' || p.status === 'suspended') return false;
    if (p.status === 'doubtful' && !includeDoubtful) return false;
    return true;
  });

  if (cleanPlayers.length === 0) {
    return {
      starters: [],
      bench: [],
      formation: '4-4-2',
      captainId: '',
      viceCaptainId: '',
      totalCost: 0,
      remainingBudget: unlimitedBudget ? 0 : STANDARD_BUDGET_LIMIT,
      starterXP: 0,
      captainBonusXP: 0,
      totalProjectedXP: 0,
      unlimitedBudget,
      riskMode,
    };
  }

  const scoredPool = cleanPlayers.map((p) => scorePlayer(p, riskMode));

  let squad15: ScoredPlayer[];
  try {
    squad15 = unlimitedBudget
      ? buildUnlimitedSquad(scoredPool, riskMode)
      : buildBudgetSquad(scoredPool, riskMode);
  } catch {
    squad15 = buildBestPartialSquad(scoredPool, riskMode, unlimitedBudget);
  }

  const { formation, starters, bench } = selectBestLineup(squad15, riskMode);
  const { captain, viceCaptain } = selectCaptainAndVice(starters, riskMode, lockedCaptainId);

  const totalCost = round1(squad15.reduce((sum, p) => sum + p.price, 0));
  const remainingBudget = unlimitedBudget ? 0 : round1(Math.max(0, STANDARD_BUDGET_LIMIT - totalCost));
  const starterXP = round2(starters.reduce((sum, p) => sum + p.xP, 0));
  const captainBonusXP = round2(captain?.xP ?? 0);
  const totalProjectedXP = round2(starterXP + captainBonusXP);

  return {
    starters,
    bench,
    formation,
    captainId: captain?.id ?? '',
    viceCaptainId: viceCaptain?.id ?? '',
    totalCost,
    remainingBudget,
    starterXP,
    captainBonusXP,
    totalProjectedXP,
    unlimitedBudget,
    riskMode,
  };
}
