export const BLACKLISTED_TEAM_TOKENS = [
  'amedspor',
  'amed sfk',
  'amed sk',
  'amed sportif',
  'amed sport',
  'amed',
] as const;

function normalizeTurkish(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks whether a club/team name matches the hard-blacklisted Amedspor filter.
 */
export function isBlacklistedTeam(teamName: string | null | undefined): boolean {
  if (!teamName) return false;
  const normalized = normalizeTurkish(teamName);
  if (!normalized) return false;
  return BLACKLISTED_TEAM_TOKENS.some((token) => {
    const pattern = new RegExp(`(^|\\s)${token}(\\s|$)`, 'i');
    return normalized.includes('amedspor') || pattern.test(normalized);
  });
}

/**
 * Excludes any player belonging to a blacklisted club from the pool.
 */
export function filterBlacklistedPlayers<T extends { team: string }>(players: T[]): T[] {
  return players.filter((player) => !isBlacklistedTeam(player.team));
}

/**
 * Runtime guard for tests and validation: throws if any blacklisted player leaked in.
 */
export function assertNoBlacklistedPlayers<T extends { team: string; name?: string }>(players: T[]): void {
  const violation = players.find((p) => isBlacklistedTeam(p.team));
  if (violation) {
    throw new Error(
      `Kara liste ihlali: "${violation.name ?? 'Bilinmeyen'}" (${violation.team}) havuzda bulunamaz.`
    );
  }
}
