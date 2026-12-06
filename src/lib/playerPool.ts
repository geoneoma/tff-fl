import { isBlacklistedTeam } from '@/lib/blacklist';
import {
  CaptainCandidate,
  ImportedPlayerOverride,
  InjuryReport,
  NostradamusMatch,
  Player,
  PlayerStatus,
} from '@/types/fantasy';

/**
 * Turkish-safe, diacritic-insensitive normalizer so accented and plain
 * Latin spellings match reliably across imported JSON sections.
 */
export function normalizeFoldedName(name: string): string {
  return name
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const BIG4_CLUBS = new Set(['galatasaray', 'fenerbahce', 'besiktas', 'trabzonspor']);

/**
 * Infers realistic default ownership when omitted in imported JSON so the 3 tactics
 * (balanced, aggressive, all_in) still differentiate meaningfully.
 */
export function inferDefaultOwnership(team: string, price: number, xP?: number): number {
  const isBig4 = BIG4_CLUBS.has(normalizeFoldedName(team));
  const highImpact = (xP !== undefined && xP >= 7.8) || price >= 7.5;
  if (isBig4) {
    if (highImpact) return xP !== undefined && xP >= 9.0 ? 52 : 40;
    return price >= 5.5 ? 28 : 22;
  }
  if (highImpact) return 18;
  return price >= 5.5 ? 11 : 7;
}

export interface BuildActivePlayersPoolParams {
  basePlayers: Player[];
  matches: NostradamusMatch[];
  injuries: InjuryReport[];
  playerOverrides?: ImportedPlayerOverride[];
  captainCandidates?: CaptainCandidate[];
}

export function buildActivePlayersPool({
  basePlayers,
  matches,
  injuries,
  playerOverrides = [],
  captainCandidates = [],
}: BuildActivePlayersPoolParams): Player[] {
  const injuryMap = new Map<string, { status: PlayerStatus; note: string }>();
  for (const report of injuries) {
    injuryMap.set(normalizeFoldedName(report.playerName), {
      status: report.status,
      note: report.note,
    });
  }

  const matchByTeam = new Map<
    string,
    { opponent: string; opponentShort: string; isHome: boolean; fdr: 1 | 2 | 3 | 4 | 5 }
  >();
  for (const match of matches) {
    matchByTeam.set(normalizeFoldedName(match.homeTeam), {
      opponent: match.awayTeam,
      opponentShort: match.awayTeam.slice(0, 3).toUpperCase(),
      isHome: true,
      fdr: match.fdrHome,
    });
    matchByTeam.set(normalizeFoldedName(match.awayTeam), {
      opponent: match.homeTeam,
      opponentShort: match.homeTeam.slice(0, 3).toUpperCase(),
      isHome: false,
      fdr: match.fdrAway,
    });
  }

  const captainByName = new Map<string, CaptainCandidate>();
  for (const cand of captainCandidates) {
    captainByName.set(normalizeFoldedName(cand.playerName), cand);
  }

  const overrideById = new Map<string, ImportedPlayerOverride>();
  const overrideByName = new Map<string, ImportedPlayerOverride>();
  for (const ov of playerOverrides) {
    if (ov.id) overrideById.set(ov.id, ov);
    if (ov.name) overrideByName.set(normalizeFoldedName(ov.name), ov);
  }

  const matchedKeys = new Set<string>();
  const updatedPool: Player[] = [];

  for (const player of basePlayers) {
    if (isBlacklistedTeam(player.team)) continue;
    let nextPlayer: Player = player;

    const imported =
      overrideById.get(player.id) ?? overrideByName.get(normalizeFoldedName(player.name));
    if (imported) {
      if (imported.id) matchedKeys.add(`id:${imported.id}`);
      if (imported.name) matchedKeys.add(`name:${normalizeFoldedName(imported.name)}`);
      if (imported.team && isBlacklistedTeam(imported.team)) {
        continue;
      }

      nextPlayer = {
        ...nextPlayer,
        ...(imported.team ? { team: imported.team } : {}),
        ...(imported.teamShort ? { teamShort: imported.teamShort } : {}),
        ...(imported.position ? { position: imported.position } : {}),
        ...(imported.price !== undefined ? { price: imported.price } : {}),
        ...(imported.ownership !== undefined ? { ownership: imported.ownership } : {}),
        ...(imported.xP !== undefined ? { xPOverride: imported.xP } : {}),
        ...(imported.status !== undefined ? { status: imported.status } : {}),
        ...(imported.statusNote !== undefined ? { statusNote: imported.statusNote } : {}),
        ...(imported.ceilingRating !== undefined ? { ceilingRating: imported.ceilingRating } : {}),
        ...(imported.isPenaltyTaker !== undefined
          ? { isPenaltyTaker: imported.isPenaltyTaker }
          : {}),
        ...(imported.isSetPieceTaker !== undefined
          ? { isSetPieceTaker: imported.isSetPieceTaker }
          : {}),
        ...(imported.isAttackingDefender !== undefined
          ? { isAttackingDefender: imported.isAttackingDefender }
          : {}),
        ...(imported.reasons !== undefined ? { customReasons: imported.reasons } : {}),
      };
    }

    const matchFixture = matchByTeam.get(normalizeFoldedName(nextPlayer.team));
    if (matchFixture) {
      nextPlayer = {
        ...nextPlayer,
        nextFixture: {
          ...nextPlayer.nextFixture,
          opponent: matchFixture.opponent,
          opponentShort: matchFixture.opponentShort,
          isHome: matchFixture.isHome,
          fdr: matchFixture.fdr,
        },
      };
    }

    if (imported?.nextFixture) {
      nextPlayer = {
        ...nextPlayer,
        nextFixture: {
          ...nextPlayer.nextFixture,
          ...imported.nextFixture,
        },
      };
    }

    const injury = injuryMap.get(normalizeFoldedName(nextPlayer.name));
    if (injury) {
      nextPlayer = {
        ...nextPlayer,
        status: injury.status,
        statusNote: injury.note,
      };
    }

    updatedPool.push(nextPlayer);
  }

  // Upsert (insert) newly imported players not present in the base seed pool
  let extraIdx = 1;
  for (const ov of playerOverrides) {
    const idMatched = ov.id ? matchedKeys.has(`id:${ov.id}`) : false;
    const nameMatched = ov.name ? matchedKeys.has(`name:${normalizeFoldedName(ov.name)}`) : false;
    if (idMatched || nameMatched || !ov.name) continue;

    const captain = captainByName.get(normalizeFoldedName(ov.name));
    const team = ov.team ?? captain?.team ?? 'Süper Lig';
    if (isBlacklistedTeam(team)) continue;

    const position = ov.position ?? captain?.position ?? 'MID';
    const xP = ov.xP ?? captain?.xP;
    const price = ov.price ?? 6.0;
    const matchFixture = matchByTeam.get(normalizeFoldedName(team));
    const injury = injuryMap.get(normalizeFoldedName(ov.name));

    updatedPool.push({
      id: ov.id || `imported-p-${extraIdx++}`,
      name: ov.name,
      team,
      teamShort: ov.teamShort || team.slice(0, 3).toUpperCase(),
      position,
      price,
      ownership: ov.ownership ?? captain?.ownership ?? inferDefaultOwnership(team, price, xP),
      baseGoalsPer90: position === 'FWD' ? 0.45 : position === 'MID' ? 0.3 : 0.08,
      baseAssistsPer90: position === 'MID' ? 0.35 : 0.15,
      baseCleanSheetRate: position === 'GK' || position === 'DEF' ? 0.38 : 0.2,
      baseSavesPer90: position === 'GK' ? 3.5 : 0,
      isPenaltyTaker: ov.isPenaltyTaker ?? false,
      isSetPieceTaker: ov.isSetPieceTaker ?? false,
      isAttackingDefender: ov.isAttackingDefender ?? position === 'DEF',
      status: injury?.status ?? ov.status ?? 'available',
      statusNote: injury?.note ?? ov.statusNote,
      ceilingRating: ov.ceilingRating ?? (xP !== undefined && xP >= 8 ? 88 : 78),
      ...(xP !== undefined ? { xPOverride: xP } : {}),
      ...(ov.reasons && ov.reasons.length > 0 ? { customReasons: ov.reasons } : {}),
      nextFixture: {
        opponent: ov.nextFixture?.opponent ?? matchFixture?.opponent ?? 'Rakip',
        opponentShort:
          ov.nextFixture?.opponentShort ??
          (ov.nextFixture?.opponent
            ? ov.nextFixture.opponent.slice(0, 3).toUpperCase()
            : matchFixture?.opponentShort ?? 'RKP'),
        isHome: ov.nextFixture?.isHome ?? matchFixture?.isHome ?? true,
        fdr: ov.nextFixture?.fdr ?? matchFixture?.fdr ?? 3,
        opponentConcededLast5: ov.nextFixture?.opponentConcededLast5 ?? 6,
        opponentCardsLast5: ov.nextFixture?.opponentCardsLast5 ?? 10,
      },
    });
  }

  return updatedPool;
}
