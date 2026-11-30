import { CURRENT_GAMEWEEK, MID_SEASON_RESET_GW } from '@/data/superLigSeed';
import {
  CardInventory,
  CardPlanRecommendation,
  TeamFixtureRow,
  WeeklyCardScore,
} from '@/types/fantasy';

const BIG4_CAPTAIN_MAP: Record<string, string> = {
  GS: 'Victor Osimhen / Barış Alper',
  FB: 'Dušan Tadić / Y. En-Nesyri',
  BJK: 'Rafa Silva / C. Immobile',
  TS: 'Simon Banza / Pedro Malheiro',
};

/**
 * Evaluates a 4-week upcoming fixture window for free manager cards:
 * - 1x Ücretsiz Tripleks Kaptan (x3)
 * - 1x Ücretsiz Limitsiz Bütçe (∞)
 * Accounts for the Week 16 mid-season card reset and strictly excludes paid cards.
 */
export function buildCardPlan(
  matrixRows: TeamFixtureRow[],
  inventory: CardInventory,
  currentGameweek: number = CURRENT_GAMEWEEK
): CardPlanRecommendation {
  const big4Rows = matrixRows.filter((r) => r.isBig4);
  const weeks = Array.from(
    new Set(matrixRows.flatMap((r) => r.fixtures.map((f) => f.gameweek)))
  ).sort((a, b) => a - b);

  const weeklyScores: WeeklyCardScore[] = weeks.map((gw) => {
    const isResetWeek = gw === MID_SEASON_RESET_GW;
    const isPreReset = gw < MID_SEASON_RESET_GW;

    let convergence = 0;
    let bestSinglePeak = 0;
    let bestCaptainTeam = 'GS';
    const easyHomeBig4Teams: string[] = [];

    for (const row of big4Rows) {
      const cell = row.fixtures.find((f) => f.gameweek === gw);
      if (!cell) continue;

      const fdrScore = (6 - cell.fdr) * 16; // FDR 1 => 80, FDR 2 => 64, FDR 5 => 16
      const homeBonus = cell.isHome ? 22 : 0;
      const singleScore = fdrScore + homeBonus;

      if (cell.isHome && cell.fdr <= 2) {
        easyHomeBig4Teams.push(row.teamShort);
        convergence += 28 + (3 - cell.fdr) * 8;
      } else if (cell.fdr <= 2) {
        convergence += 18;
      } else if (cell.fdr >= 4) {
        convergence -= 8;
      }

      if (singleScore > bestSinglePeak) {
        bestSinglePeak = singleScore;
        bestCaptainTeam = row.teamShort;
      }
    }

    // Bonus when multiple Big-4 clubs dodge each other in the same week
    const big4ConvergenceScore = Math.max(10, Math.min(100, convergence));
    const singleCaptainPeakScore = Math.max(10, Math.min(100, bestSinglePeak));

    const summary =
      easyHomeBig4Teams.length >= 2
        ? `${easyHomeBig4Teams.join(' & ')} iç sahada kolay eşleşmede`
        : easyHomeBig4Teams.length === 1
          ? `${easyHomeBig4Teams[0]} iç saha avantajıyla öne çıkıyor`
          : 'Büyük 4’lü deplasman/derbi ağırlıklı dengeli hafta';

    return {
      gameweek: gw,
      isPreReset,
      isResetWeek,
      big4ConvergenceScore,
      singleCaptainPeakScore,
      easyHomeBig4Teams,
      topCaptainPick: BIG4_CAPTAIN_MAP[bestCaptainTeam] ?? 'Süper Lig Yıldızı',
      summary,
    };
  });

  const hasTripleCaptain = inventory.tripleCaptainUsedGw === null;
  const hasUnlimited = inventory.unlimitedBudgetUsedGw === null;

  const candidateWeeks = weeklyScores.filter((w) => w.gameweek >= currentGameweek);
  const preResetWeeks = candidateWeeks.filter((w) => w.isPreReset);
  const activePool =
    !inventory.secondHalfResetDone && preResetWeeks.length >= 2 ? preResetWeeks : candidateWeeks;

  let tripleCaptainWeek: number | null = null;
  let unlimitedBudgetWeek: number | null = null;

  if (hasTripleCaptain && activePool.length > 0) {
    const sortedForTriple = [...activePool].sort(
      (a, b) => b.singleCaptainPeakScore - a.singleCaptainPeakScore || a.gameweek - b.gameweek
    );
    tripleCaptainWeek = sortedForTriple[0].gameweek;
  }

  if (hasUnlimited && activePool.length > 0) {
    const sortedForUnlimited = [...activePool].sort(
      (a, b) => b.big4ConvergenceScore - a.big4ConvergenceScore || a.gameweek - b.gameweek
    );
    // Avoid stacking x3 and ∞ on the same week unless there's only 1 week left
    const nonOverlapping = sortedForUnlimited.find((w) => w.gameweek !== tripleCaptainWeek);
    unlimitedBudgetWeek = (nonOverlapping ?? sortedForUnlimited[0]).gameweek;
  }

  // If both cards are free and two pre-reset weeks exist, verify combined pair score maximizes synergy
  if (hasTripleCaptain && hasUnlimited && activePool.length >= 2) {
    let bestPairScore = -Infinity;
    for (const wTriple of activePool) {
      for (const wUnl of activePool) {
        if (wTriple.gameweek === wUnl.gameweek) continue;
        const pairScore = wTriple.singleCaptainPeakScore + wUnl.big4ConvergenceScore;
        if (pairScore > bestPairScore) {
          bestPairScore = pairScore;
          tripleCaptainWeek = wTriple.gameweek;
          unlimitedBudgetWeek = wUnl.gameweek;
        }
      }
    }
  }

  let headline: string;
  if (tripleCaptainWeek !== null && unlimitedBudgetWeek !== null) {
    headline = `x3 Kaptan'ı ${tripleCaptainWeek}. haftada, Limitsiz Bütçe'yi ${unlimitedBudgetWeek}. haftada bas`;
  } else if (tripleCaptainWeek !== null) {
    headline = `Ücretsiz x3 Kaptan kartını ${tripleCaptainWeek}. haftada kullan`;
  } else if (unlimitedBudgetWeek !== null) {
    headline = `Ücretsiz Limitsiz Bütçe (∞) kartını ${unlimitedBudgetWeek}. haftada kullan`;
  } else {
    headline = `${MID_SEASON_RESET_GW}. hafta devre arası sıfırlamasında yeni ücretsiz kartlar tanımlanacak`;
  }

  const tcWeekData = weeklyScores.find((w) => w.gameweek === tripleCaptainWeek);
  const unlWeekData = weeklyScores.find((w) => w.gameweek === unlimitedBudgetWeek);

  const rationaleParts: string[] = [];
  if (tcWeekData) {
    rationaleParts.push(
      `${tcWeekData.gameweek}. Hafta (${tcWeekData.topCaptainPick}): Tekil kaptan eşleşme zirvesi (${tcWeekData.singleCaptainPeakScore}/100) ile x3 çarpanından maksimum tavan alınır.`
    );
  }
  if (unlWeekData) {
    rationaleParts.push(
      `${unlWeekData.gameweek}. Hafta: ${unlWeekData.summary} (${unlWeekData.big4ConvergenceScore}/100 uyum) — 100M sınırı olmadan tüm yıldızlar kadroya sığdırılabilir.`
    );
  }
  if (rationaleParts.length === 0) {
    rationaleParts.push(
      'İlk yarı ücretsiz hakların kullanılmış görünüyor. Devre arası sıfırlamasını bekleyip yeni ücretsiz haklarla 2. yarıya tam güç başla (ek nakit harcama yok).'
    );
  }

  const weeksLeftToReset = Math.max(0, MID_SEASON_RESET_GW - currentGameweek);
  const preResetWarning =
    (hasTripleCaptain || hasUnlimited) && weeksLeftToReset > 0 && weeksLeftToReset <= 3
      ? `${MID_SEASON_RESET_GW}. hafta devre arası sıfırlamasına sadece ${weeksLeftToReset} hafta kaldı! Kullanılmayan ücretsiz hakların yanmaması için sıfırlama öncesi mutlaka aktif et.`
      : null;

  return {
    tripleCaptainWeek,
    unlimitedBudgetWeek,
    headline,
    rationale: rationaleParts.join(' '),
    preResetWarning,
    weeklyScores,
    matrixRows,
  };
}
