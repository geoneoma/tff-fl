import { Player, PlayerFixture, Position, RiskMode, RiskTag, ScoredPlayer } from '@/types/fantasy';

export const TFF_GOAL_POINTS: Record<Position, number> = {
  GK: 6,
  DEF: 6,
  MID: 5,
  FWD: 4,
};

export const TFF_CLEAN_SHEET_POINTS: Record<Position, number> = {
  GK: 4,
  DEF: 4,
  MID: 1,
  FWD: 0,
};

export const TFF_ASSIST_POINTS = 3;
export const TFF_APPEARANCE_POINTS = 2;

/**
 * Calculates a 0-100 matchup favorability score from home advantage, FDR,
 * and opponent's last-5 matches defensive/disciplinary vulnerability.
 */
export function calculateMatchupScore(fixture: PlayerFixture): number {
  const fdrComponent = (6 - fixture.fdr) * 14; // FDR 1 => 70, FDR 5 => 14
  const homeComponent = fixture.isHome ? 12 : 0;
  const concededComponent = Math.min(18, fixture.opponentConcededLast5 * 1.8);
  const cardsComponent = Math.min(10, fixture.opponentCardsLast5 * 0.7);
  const raw = fdrComponent + homeComponent + concededComponent + cardsComponent - 10;
  return Math.max(15, Math.min(100, Math.round(raw)));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Scores an individual player using TFF FL scoring rules and selected risk strategy.
 */
export function scorePlayer(player: Player, riskMode: RiskMode): ScoredPlayer {
  const fixture = player.nextFixture;
  const matchupScore = calculateMatchupScore(fixture);

  const homeAttackMult = fixture.isHome ? 1.12 : 0.94;
  const fdrAttackMult = [1.26, 1.14, 1.0, 0.86, 0.72][fixture.fdr - 1];
  const concededFactor = clamp(0.75 + fixture.opponentConcededLast5 * 0.045, 0.75, 1.35);

  const attackMult = homeAttackMult * fdrAttackMult * concededFactor;

  const expectedGoals = player.baseGoalsPer90 * attackMult;
  const expectedAssists = player.baseAssistsPer90 * attackMult;

  const homeCsShift = fixture.isHome ? 0.07 : -0.05;
  const fdrCsMult = [1.22, 1.1, 0.98, 0.8, 0.62][fixture.fdr - 1];
  const csProb = clamp(player.baseCleanSheetRate * fdrCsMult + homeCsShift, 0.08, 0.68);

  const goalPoints = expectedGoals * TFF_GOAL_POINTS[player.position];
  const assistPoints = expectedAssists * TFF_ASSIST_POINTS;
  const csPoints = csProb * TFF_CLEAN_SHEET_POINTS[player.position];
  const savePoints =
    player.position === 'GK'
      ? (player.baseSavesPer90 * (0.85 + fixture.fdr * 0.08)) / 3
      : 0;

  // Penalty and set-piece multipliers amplified against card-prone opponents
  const cardVulnerabilityMult = fixture.opponentCardsLast5 >= 12 ? 1.25 : 1.0;
  const penaltyBonus = player.isPenaltyTaker ? 0.85 * cardVulnerabilityMult : 0;
  const setPieceCornerBonus = player.isSetPieceTaker ? 0.55 * (fixture.isHome ? 1.1 : 1.0) : 0;
  const attackingDefBonus =
    player.position === 'DEF' && player.isAttackingDefender ? 0.45 * fdrAttackMult : 0;

  const setPieceBonus = round2(penaltyBonus + setPieceCornerBonus);

  // TFF FL rewards attacking defenders heavily (6p goal + 4p CS)
  const baseXP =
    TFF_APPEARANCE_POINTS +
    goalPoints +
    assistPoints +
    csPoints +
    savePoints +
    setPieceBonus +
    attackingDefBonus;

  const xP =
    typeof player.xPOverride === 'number' && Number.isFinite(player.xPOverride)
      ? round2(Math.max(0, player.xPOverride))
      : round2(baseXP);

  // Risk-mode weighting
  let adjustedScore = xP;
  if (riskMode === 'balanced') {
    const stabilityBoost = (player.ownership / 100) * 1.45;
    const csStability = player.position === 'GK' || player.position === 'DEF' ? csProb * 1.2 : 0;
    const setPieceReliability = player.isPenaltyTaker ? 0.45 : player.isSetPieceTaker ? 0.25 : 0;
    adjustedScore = xP + stabilityBoost + csStability + setPieceReliability;
  } else if (riskMode === 'aggressive') {
    const ceilingBoost = ((player.ceilingRating - 65) / 35) * 1.35;
    const attackingRoleBoost =
      player.position === 'FWD'
        ? 0.85
        : player.position === 'MID'
          ? 0.5
          : player.isAttackingDefender
            ? 0.75
            : -0.25;
    const easyFixtureBoost = fixture.fdr <= 2 ? 0.55 : 0;
    const homeBoost = fixture.isHome ? 0.35 : 0;
    const diffBoost = player.ownership < 28 ? ((28 - player.ownership) / 28) * 0.75 : 0;
    adjustedScore =
      xP * 1.08 + ceilingBoost + attackingRoleBoost + easyFixtureBoost + homeBoost + diffBoost;
  } else {
    // all_in: heavily reward high ceiling + low ownership differentials, penalize template chalk
    const ceilingBoost = ((player.ceilingRating - 60) / 40) * 2.15;
    const lowOwnershipBoost =
      player.ownership < 25
        ? ((25 - player.ownership) / 25) * 2.4 + 0.9
        : ((100 - player.ownership) / 100) * 1.4;
    const chalkPenalty = player.ownership >= 35 ? ((player.ownership - 32) / 68) * 2.85 : 0;
    adjustedScore = xP + ceilingBoost + lowOwnershipBoost - chalkPenalty;
  }

  let riskTag: RiskTag;
  if (player.ownership >= 30) {
    riskTag = 'Banko';
  } else if (player.ownership >= 15) {
    riskTag = 'Dengeli';
  } else if (player.ceilingRating >= 78) {
    riskTag = 'Differential';
  } else {
    riskTag = 'Yüksek Risk';
  }

  const reasons: string[] = [];
  if (player.position === 'DEF' && player.isAttackingDefender) {
    reasons.push(
      `Defans golü (6p) + CS (4p) katsayısı ile %${Math.round(csProb * 100)} gol yememe ihtimali.`
    );
  } else if (player.position === 'GK') {
    reasons.push(
      `%${Math.round(csProb * 100)} Clean Sheet olasılığı ve maç başı ${player.baseSavesPer90.toFixed(1)} kurtarış ortalaması.`
    );
  }

  if (player.isPenaltyTaker && player.isSetPieceTaker) {
    reasons.push('Penaltı + korner/frikik kullanıcısı olarak çift duran top çarpanı.');
  } else if (player.isPenaltyTaker) {
    reasons.push(
      fixture.opponentCardsLast5 >= 12
        ? `Birinci penaltıcı; rakip son 5 maçta ${fixture.opponentCardsLast5} kart görerek ceza sahası riski taşıyor.`
        : 'Takımın birinci penaltıcısı olduğu için ekstra xP çarpanı.'
    );
  } else if (player.isSetPieceTaker) {
    reasons.push('Korner ve serbest vuruş organizasyonlarında asist tavanı yüksek.');
  }

  if (fixture.isHome && fixture.fdr <= 2) {
    reasons.push(
      `İç sahada ${fixture.opponent} (FDR ${fixture.fdr}) karşısında son 5 maçta ${fixture.opponentConcededLast5} gol yiyen savunmaya denk geliyor.`
    );
  } else if (reasons.length < 2) {
    reasons.push(
      `${fixture.isHome ? 'İç saha' : 'Deplasman'} eşleşme skoru ${matchupScore}/100 (FDR ${fixture.fdr}).`
    );
  }

  if (riskMode === 'all_in' && player.ownership < 15) {
    reasons.push(`%${player.ownership} düşük sahiplik + ${player.ceilingRating} tavan puanı ile lider farkını kapatma hamlesi.`);
  } else if (riskMode === 'aggressive' && player.ownership < 22 && player.ceilingRating >= 80) {
    reasons.push(`%${player.ownership} sahiplik oranıyla tırmanış modunda ideal differential.`);
  }

  const finalReasons =
    player.customReasons && player.customReasons.length > 0
      ? [...player.customReasons, ...reasons].slice(0, 3)
      : reasons.slice(0, 3);

  return {
    ...player,
    xP,
    matchupScore,
    csProb: round2(csProb),
    setPieceBonus,
    adjustedScore: round2(adjustedScore),
    riskTag,
    reasons: finalReasons,
  };
}
