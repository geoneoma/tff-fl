import { isBlacklistedTeam } from '@/lib/blacklist';
import { normalizeFoldedName } from '@/lib/playerPool';
import { Player, PlayerFixture, Position } from '@/types/fantasy';

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/tur.1';
const ESPN_STANDINGS_URL = 'https://site.api.espn.com/apis/v2/sports/soccer/tur.1/standings';

export interface LiveTeamStanding {
  team: string;
  teamShort: string;
  rank: number;
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

export interface LiveFixture {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  dateIso: string;
  kickoff: string;
  fdrHome: 1 | 2 | 3 | 4 | 5;
  fdrAway: 1 | 2 | 3 | 4 | 5;
}

export interface LivePlayerCandidate {
  id: string;
  name: string;
  team: string;
  teamShort: string;
  position: Position;
  appearances: number;
  subIns: number;
  goals: number;
  assists: number;
  shotsOnTarget: number;
  saves: number;
  goalsConceded: number;
  yellowCards: number;
  redCards: number;
  startedLastMatch: boolean;
  playedLastMatch: boolean;
  missedLastMatch?: boolean;
  suspendedLastMatchNote?: string;
  price: number;
  ownership: number;
  baseGoalsPer90: number;
  baseAssistsPer90: number;
  baseCleanSheetRate: number;
  baseSavesPer90: number;
  ceilingRating: number;
  isAttackingDefender: boolean;
  isPenaltyTaker: boolean;
  isSetPieceTaker: boolean;
}

export interface LiveSuperLigSnapshot {
  gameweek: number;
  seasonLabel: string;
  standings: LiveTeamStanding[];
  matches: LiveFixture[];
  allUpcomingFixtures: LiveFixture[];
  players: LivePlayerCandidate[];
  fetchedAt: string;
}

const TEAM_NAME_MAP: Record<string, string> = {
  alanyaspor: 'Alanyaspor',
  'amed sfk': 'Amed SFK',
  amedspor: 'Amedspor',
  besiktas: 'Beşiktaş',
  'caykur rizespor': 'Çaykur Rizespor',
  rizespor: 'Çaykur Rizespor',
  'corum fk': 'Çorum FK',
  'erzurum bb': 'Erzurumspor FK',
  erzurumspor: 'Erzurumspor FK',
  'erzurumspor fk': 'Erzurumspor FK',
  eyupspor: 'Eyüpspor',
  fenerbahce: 'Fenerbahçe',
  galatasaray: 'Galatasaray',
  'gaziantep fk': 'Gaziantep FK',
  genclerbirligi: 'Gençlerbirliği',
  goztepe: 'Göztepe',
  'istanbul basaksehir': 'Başakşehir',
  basaksehir: 'Başakşehir',
  kasimpasa: 'Kasımpaşa',
  kocaelispor: 'Kocaelispor',
  konyaspor: 'Konyaspor',
  samsunspor: 'Samsunspor',
  trabzonspor: 'Trabzonspor',
  sivasspor: 'Sivasspor',
  antalyaspor: 'Antalyaspor',
  kayserispor: 'Kayserispor',
  hatayspor: 'Hatayspor',
  'bodrum fk': 'Bodrum FK',
};

const TEAM_SHORT_MAP: Record<string, string> = {
  galatasaray: 'GS',
  fenerbahce: 'FB',
  besiktas: 'BJK',
  trabzonspor: 'TS',
  basaksehir: 'BŞK',
  'istanbul basaksehir': 'BŞK',
  samsunspor: 'SAM',
  goztepe: 'GÖZ',
  kasimpasa: 'KAS',
  kocaelispor: 'KOC',
  'caykur rizespor': 'RİZ',
  'corum fk': 'ÇOR',
  konyaspor: 'KON',
  genclerbirligi: 'GEN',
  'erzurumspor fk': 'ERZ',
  alanyaspor: 'ALA',
  'gaziantep fk': 'GFK',
  eyupspor: 'EYP',
};

export function normalizeTurkishTeamName(raw: string): string {
  const folded = normalizeFoldedName(raw);
  return TEAM_NAME_MAP[folded] ?? raw.trim();
}

export function shortTeamCode(team: string): string {
  const folded = normalizeFoldedName(team);
  return TEAM_SHORT_MAP[folded] ?? team.slice(0, 3).toUpperCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampFdr(val: number): 1 | 2 | 3 | 4 | 5 {
  return clamp(Math.round(val), 1, 5) as 1 | 2 | 3 | 4 | 5;
}

export function computeBaselineFdr(
  teamStanding: LiveTeamStanding | undefined,
  oppStanding: LiveTeamStanding | undefined,
  isHome: boolean
): 1 | 2 | 3 | 4 | 5 {
  if (!oppStanding) return isHome ? 2 : 3;
  const oppRank = oppStanding.rank || 9;
  const teamRank = teamStanding?.rank || 9;
  const rankDiff = oppRank - teamRank; // positive => opponent is weaker
  let raw = 3;
  if (oppRank <= 3) raw = 5;
  else if (oppRank <= 6) raw = 4;
  else if (oppRank <= 12) raw = 3;
  else if (oppRank <= 15) raw = 2;
  else raw = 1;

  if (isHome) raw -= 1;
  if (rankDiff >= 7) raw -= 1;
  if (rankDiff <= -7) raw += 1;

  return clampFdr(raw);
}

function formatIstanbulKickoff(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Hafta Sonu';
  const day = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    weekday: 'long',
  }).format(date);
  const time = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const capitalized = day.charAt(0).toUpperCase() + day.slice(1);
  return `${capitalized} ${time}`;
}

function toYyyymmddUtc(isoDate: string): string {
  const d = new Date(isoDate);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function clusterCalendarDates(calendarIso: string[]): string[][] {
  const sorted = [...calendarIso]
    .filter((d) => !Number.isNaN(new Date(d).getTime()))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

  const clusters: string[][] = [];
  for (const iso of sorted) {
    const t = new Date(iso).getTime();
    const lastCluster = clusters[clusters.length - 1];
    if (!lastCluster) {
      clusters.push([iso]);
      continue;
    }
    const prevT = new Date(lastCluster[lastCluster.length - 1]).getTime();
    const diffDays = (t - prevT) / (1000 * 60 * 60 * 24);
    if (diffDays <= 2.5) {
      lastCluster.push(iso);
    } else {
      clusters.push([iso]);
    }
  }
  return clusters;
}

async function fetchJson<T>(url: string, fetchImpl: typeof fetch): Promise<T> {
  const res = await fetchImpl(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`ESPN API hatası (${res.status}): ${url}`);
  }
  return (await res.json()) as T;
}

interface EspnScoreboardEvent {
  id?: string;
  date?: string;
  competitions?: Array<{
    status?: { type?: { name?: string } };
    competitors?: Array<{
      homeAway?: 'home' | 'away';
      team?: { id?: string; displayName?: string };
    }>;
  }>;
}

interface EspnScoreboardResponse {
  leagues?: Array<{
    season?: { displayName?: string };
    calendar?: string[];
  }>;
  events?: EspnScoreboardEvent[];
}

interface EspnStandingsResponse {
  children?: Array<{
    standings?: {
      entries?: Array<{
        team?: { displayName?: string };
        stats?: Array<{ name?: string; value?: number }>;
      }>;
    };
  }>;
}

interface EspnTeamsResponse {
  sports?: Array<{
    leagues?: Array<{
      teams?: Array<{
        team?: { id?: string; displayName?: string };
      }>;
    }>;
  }>;
}

interface EspnRosterResponse {
  athletes?: Array<{
    id?: string;
    fullName?: string;
    displayName?: string;
    position?: { abbreviation?: string };
    injuries?: Array<unknown>;
    status?: { type?: string };
    statistics?: {
      splits?: {
        categories?: Array<{
          name?: string;
          stats?: Array<{ name?: string; value?: number }>;
        }>;
      };
    };
  }>;
}

interface EspnSummaryResponse {
  rosters?: Array<{
    team?: { displayName?: string };
    roster?: Array<{
      starter?: boolean;
      subbedIn?: boolean;
      athlete?: { fullName?: string; displayName?: string };
      stats?: Array<{ name?: string; value?: number }>;
    }>;
  }>;
}

function mapPosition(abbr: string | undefined): Position {
  const raw = (abbr ?? '').toUpperCase();
  if (raw === 'G' || raw === 'GK') return 'GK';
  if (raw === 'D' || raw === 'DEF') return 'DEF';
  if (raw === 'F' || raw === 'FWD' || raw === 'ST') return 'FWD';
  return 'MID';
}

function readStat(
  categories: Array<{ name?: string; stats?: Array<{ name?: string; value?: number }> }> | undefined,
  statName: string
): number {
  if (!Array.isArray(categories)) return 0;
  for (const cat of categories) {
    for (const s of cat?.stats ?? []) {
      if (s?.name === statName && typeof s.value === 'number' && Number.isFinite(s.value)) {
        return s.value;
      }
    }
  }
  return 0;
}

export async function fetchLiveSuperLigSnapshot(
  options: { fetchImpl?: typeof fetch; now?: Date } = {}
): Promise<LiveSuperLigSnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();

  const [standingsRaw, rootScoreboard, teamsRaw] = await Promise.all([
    fetchJson<EspnStandingsResponse>(ESPN_STANDINGS_URL, fetchImpl),
    fetchJson<EspnScoreboardResponse>(`${ESPN_BASE}/scoreboard`, fetchImpl),
    fetchJson<EspnTeamsResponse>(`${ESPN_BASE}/teams`, fetchImpl),
  ]);

  const standings: LiveTeamStanding[] = [];
  const standingByTeam = new Map<string, LiveTeamStanding>();
  const entries = standingsRaw.children?.[0]?.standings?.entries ?? [];

  for (const entry of entries) {
    const rawName = entry.team?.displayName ?? '';
    if (!rawName) continue;
    const team = normalizeTurkishTeamName(rawName);
    const statMap = new Map<string, number>();
    for (const st of entry.stats ?? []) {
      if (st.name && typeof st.value === 'number') statMap.set(st.name, st.value);
    }
    const row: LiveTeamStanding = {
      team,
      teamShort: shortTeamCode(team),
      rank: Math.round(statMap.get('rank') || standings.length + 1),
      gamesPlayed: Math.round(statMap.get('gamesPlayed') || 0),
      wins: Math.round(statMap.get('wins') || 0),
      draws: Math.round(statMap.get('draws') || 0),
      losses: Math.round(statMap.get('losses') || 0),
      goalsFor: Math.round(statMap.get('pointsFor') || 0),
      goalsAgainst: Math.round(statMap.get('pointsAgainst') || 0),
      points: Math.round(statMap.get('points') || 0),
    };
    standings.push(row);
    standingByTeam.set(normalizeFoldedName(team), row);
  }

  const maxGamesPlayed = standings.reduce((m, s) => Math.max(m, s.gamesPlayed), 0);
  const seasonLabel = rootScoreboard.leagues?.[0]?.season?.displayName || 'Trendyol Süper Lig';
  const calendar = rootScoreboard.leagues?.[0]?.calendar ?? [];
  const clusters = clusterCalendarDates(calendar);

  // Locate the next full upcoming round cluster (>= 5 scheduled matches)
  const nowMs = now.getTime();
  const candidateClusters = clusters.filter(
    (c) => new Date(c[c.length - 1]).getTime() >= nowMs - 24 * 60 * 60 * 1000
  );

  let upcomingEvents: EspnScoreboardEvent[] = [];
  let upcomingClusterIndex = -1;

  for (const cluster of candidateClusters) {
    const dayBoards = await Promise.all(
      cluster.map((iso) =>
        fetchJson<EspnScoreboardResponse>(
          `${ESPN_BASE}/scoreboard?dates=${toYyyymmddUtc(iso)}`,
          fetchImpl
        ).catch(() => ({ events: [] }) as EspnScoreboardResponse)
      )
    );
    const events = dayBoards.flatMap((b) => b.events ?? []);
    const scheduled = events.filter(
      (ev) => ev.competitions?.[0]?.status?.type?.name === 'STATUS_SCHEDULED'
    );
    if (scheduled.length >= 5) {
      upcomingEvents = scheduled;
      upcomingClusterIndex = clusters.indexOf(cluster);
      break;
    }
  }

  // Fallback if fewer than 5 scheduled found (e.g. end of season)
  if (upcomingEvents.length === 0 && candidateClusters.length > 0) {
    const firstCluster = candidateClusters[0];
    const dayBoards = await Promise.all(
      firstCluster.map((iso) =>
        fetchJson<EspnScoreboardResponse>(
          `${ESPN_BASE}/scoreboard?dates=${toYyyymmddUtc(iso)}`,
          fetchImpl
        ).catch(() => ({ events: [] }) as EspnScoreboardResponse)
      )
    );
    upcomingEvents = dayBoards
      .flatMap((b) => b.events ?? [])
      .filter((ev) => ev.competitions?.[0]?.status?.type?.name === 'STATUS_SCHEDULED');
    upcomingClusterIndex = clusters.indexOf(firstCluster);
  }

  const gameweek = Math.max(1, maxGamesPlayed + 1);

  const allUpcomingFixtures: LiveFixture[] = [];
  for (let i = 0; i < upcomingEvents.length; i++) {
    const ev = upcomingEvents[i];
    const comp = ev.competitions?.[0];
    const homeComp = comp?.competitors?.find((c) => c.homeAway === 'home');
    const awayComp = comp?.competitors?.find((c) => c.homeAway === 'away');
    if (!homeComp?.team?.displayName || !awayComp?.team?.displayName) continue;

    const homeTeam = normalizeTurkishTeamName(homeComp.team.displayName);
    const awayTeam = normalizeTurkishTeamName(awayComp.team.displayName);
    const homeSt = standingByTeam.get(normalizeFoldedName(homeTeam));
    const awaySt = standingByTeam.get(normalizeFoldedName(awayTeam));

    allUpcomingFixtures.push({
      id: ev.id || `m-${i + 1}`,
      homeTeam,
      awayTeam,
      homeShort: shortTeamCode(homeTeam),
      awayShort: shortTeamCode(awayTeam),
      dateIso: ev.date || '',
      kickoff: formatIstanbulKickoff(ev.date || ''),
      fdrHome: computeBaselineFdr(homeSt, awaySt, true),
      fdrAway: computeBaselineFdr(awaySt, homeSt, false),
    });
  }

  // Exclude blacklisted clubs from published matches
  const matches = allUpcomingFixtures.filter(
    (m) => !isBlacklistedTeam(m.homeTeam) && !isBlacklistedTeam(m.awayTeam)
  );

  // Fetch recent completed round summaries to identify who actually started/played last match & red cards
  const pastClusters = (
    upcomingClusterIndex > 0
      ? clusters.slice(Math.max(0, upcomingClusterIndex - 2), upcomingClusterIndex + 1)
      : clusters.filter((c) => new Date(c[0]).getTime() <= nowMs).slice(-2)
  ).reverse();

  const recentPlayedByTeam = new Map<string, Set<string>>();
  const recentStartedByTeam = new Map<string, Set<string>>();
  const redCardSuspensions = new Map<string, string>(); // key: `${teamFolded}|${playerFolded}`

  const completedEvents: EspnScoreboardEvent[] = [];
  for (const cluster of pastClusters) {
    const boards = await Promise.all(
      cluster.map((iso) =>
        fetchJson<EspnScoreboardResponse>(
          `${ESPN_BASE}/scoreboard?dates=${toYyyymmddUtc(iso)}`,
          fetchImpl
        ).catch(() => ({ events: [] }) as EspnScoreboardResponse)
      )
    );
    for (const ev of boards.flatMap((b) => b.events ?? [])) {
      if (ev.competitions?.[0]?.status?.type?.name === 'STATUS_FULL_TIME') {
        completedEvents.push(ev);
      }
    }
  }

  // Sort completed events newest-first so each team uses its single most recent completed match
  completedEvents.sort(
    (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
  );

  const seenCompletedTeams = new Set<string>();
  const latestEventIds: string[] = [];
  for (const ev of completedEvents) {
    const comps = ev.competitions?.[0]?.competitors ?? [];
    const teamNames = comps
      .map((c) => (c.team?.displayName ? normalizeTurkishTeamName(c.team.displayName) : ''))
      .filter(Boolean);
    if (teamNames.some((t) => !seenCompletedTeams.has(normalizeFoldedName(t)))) {
      if (ev.id) latestEventIds.push(ev.id);
      for (const t of teamNames) seenCompletedTeams.add(normalizeFoldedName(t));
    }
  }

  const summaries = await Promise.all(
    latestEventIds.map((id) =>
      fetchJson<EspnSummaryResponse>(`${ESPN_BASE}/summary?event=${id}`, fetchImpl).catch(
        () => ({ rosters: [] }) as EspnSummaryResponse
      )
    )
  );

  for (const sum of summaries) {
    for (const teamRoster of sum.rosters ?? []) {
      const rawTeam = teamRoster.team?.displayName ?? '';
      if (!rawTeam) continue;
      const team = normalizeTurkishTeamName(rawTeam);
      const teamKey = normalizeFoldedName(team);
      if (recentPlayedByTeam.has(teamKey)) continue; // already recorded most recent match

      const playedSet = new Set<string>();
      const startedSet = new Set<string>();

      for (const entry of teamRoster.roster ?? []) {
        const name = entry.athlete?.fullName || entry.athlete?.displayName || '';
        if (!name) continue;
        const pKey = normalizeFoldedName(name);
        const didPlay = Boolean(entry.starter) || Boolean(entry.subbedIn);
        if (didPlay) playedSet.add(pKey);
        if (entry.starter) startedSet.add(pKey);

        const rc =
          entry.stats?.find((s) => s.name === 'redCards')?.value ?? 0;
        if (rc > 0) {
          redCardSuspensions.set(`${teamKey}|${pKey}`, 'Son lig maçında kırmızı kart gördü — cezalı');
        }
      }

      recentPlayedByTeam.set(teamKey, playedSet);
      recentStartedByTeam.set(teamKey, startedSet);
    }
  }

  // Fetch active 2026-27 team rosters in parallel (strictly excluding blacklisted clubs)
  const espnTeams = (teamsRaw.sports?.[0]?.leagues?.[0]?.teams ?? [])
    .map((t) => t.team)
    .filter((t): t is { id: string; displayName: string } => Boolean(t?.id && t?.displayName))
    .map((t) => ({ id: t.id, team: normalizeTurkishTeamName(t.displayName) }))
    .filter((t) => !isBlacklistedTeam(t.team));

  const rosterPayloads = await Promise.all(
    espnTeams.map(async ({ id, team }) => {
      const roster = await fetchJson<EspnRosterResponse>(
        `${ESPN_BASE}/teams/${id}/roster`,
        fetchImpl
      ).catch(() => ({ athletes: [] }) as EspnRosterResponse);
      return { team, athletes: roster.athletes ?? [] };
    })
  );

  const players: LivePlayerCandidate[] = [];

  for (const { team, athletes } of rosterPayloads) {
    const teamKey = normalizeFoldedName(team);
    const standing = standingByTeam.get(teamKey);
    const teamGames = Math.max(1, standing?.gamesPlayed || maxGamesPlayed || 10);
    const teamRank = standing?.rank || 9;
    const teamConcededPerGame = (standing?.goalsAgainst ?? 16) / teamGames;
    const baseCleanSheetRate = clamp(round2(0.54 - teamConcededPerGame * 0.14), 0.14, 0.52);

    const playedLastSet = recentPlayedByTeam.get(teamKey) ?? new Set<string>();
    const startedLastSet = recentStartedByTeam.get(teamKey) ?? new Set<string>();

    const teamCandidates: LivePlayerCandidate[] = [];

    for (const ath of athletes) {
      const name = (ath.fullName || ath.displayName || '').trim();
      if (!name) continue;
      const pKey = normalizeFoldedName(name);
      const cats = ath.statistics?.splits?.categories;

      const appearances = readStat(cats, 'appearances');
      const subIns = readStat(cats, 'subIns');
      const goals = readStat(cats, 'totalGoals');
      const assists = readStat(cats, 'goalAssists');
      const shotsOnTarget = readStat(cats, 'shotsOnTarget');
      const saves = readStat(cats, 'saves');
      const goalsConceded = readStat(cats, 'goalsConceded');
      const yellowCards = readStat(cats, 'yellowCards');
      const redCards = readStat(cats, 'redCards');

      const startedLastMatch = startedLastSet.has(pKey);
      const playedLastMatch = playedLastSet.has(pKey);
      const missedLastMatch = recentPlayedByTeam.has(teamKey) && !playedLastMatch;
      const suspendedLastMatchNote = redCardSuspensions.get(`${teamKey}|${pKey}`);

      // Filter strictly to active 2026-27 contributors
      if (!playedLastMatch && appearances < 4) continue;

      const pos = mapPosition(ath.position?.abbreviation);
      const effectiveGames = Math.max(2, appearances - subIns * 0.45);
      const baseGoalsPer90 = round2(clamp(goals / effectiveGames, pos === 'FWD' ? 0.12 : 0.03, 0.95));
      const baseAssistsPer90 = round2(clamp(assists / effectiveGames, 0.03, 0.65));
      const baseSavesPer90 = pos === 'GK' ? round1(clamp(saves / effectiveGames, 2.0, 5.2)) : 0;

      // Realistic TFF FL price & ownership derived from club strength + season output
      const rankTierBonus = teamRank <= 4 ? 1.4 : teamRank <= 8 ? 0.6 : 0;
      const outputScore = goals * 0.45 + assists * 0.35 + (startedLastMatch ? 0.8 : 0);
      const rawPrice =
        pos === 'GK'
          ? 4.2 + rankTierBonus * 0.7 + (startedLastMatch ? 0.4 : 0)
          : pos === 'DEF'
            ? 4.2 + rankTierBonus * 0.8 + Math.min(1.6, outputScore * 0.3)
            : pos === 'MID'
              ? 4.8 + rankTierBonus * 1.1 + Math.min(3.5, outputScore * 0.45)
              : 5.2 + rankTierBonus * 1.3 + Math.min(4.2, outputScore * 0.5);
      const price = round1(clamp(rawPrice, 4.2, 11.2));

      const ownership = Math.round(
        clamp(
          (teamRank <= 4 ? 18 : 6) +
            goals * 2.5 +
            assists * 2.0 +
            (startedLastMatch ? 6 : 0),
          4,
          68
        )
      );

      const ceilingRating = Math.round(
        clamp(66 + goals * 2.2 + assists * 2.0 + (shotsOnTarget >= 10 ? 5 : 0) + (teamRank <= 5 ? 5 : 0), 68, 97)
      );

      const isAttackingDefender = pos === 'DEF' && (goals + assists >= 2 || shotsOnTarget >= 4);

      teamCandidates.push({
        id: `espn-${ath.id || `${teamKey}-${pKey}`}`,
        name,
        team,
        teamShort: shortTeamCode(team),
        position: pos,
        appearances,
        subIns,
        goals,
        assists,
        shotsOnTarget,
        saves,
        goalsConceded,
        yellowCards,
        redCards,
        startedLastMatch,
        playedLastMatch,
        ...(missedLastMatch ? { missedLastMatch: true } : {}),
        ...(suspendedLastMatchNote ? { suspendedLastMatchNote } : {}),
        price,
        ownership,
        baseGoalsPer90,
        baseAssistsPer90,
        baseCleanSheetRate,
        baseSavesPer90,
        ceilingRating,
        isAttackingDefender,
        isPenaltyTaker: false,
        isSetPieceTaker: false,
      });
    }

    // Keep top contributors per club (prioritizing those who actually played last match)
    teamCandidates.sort((a, b) => {
      const aScore = (a.startedLastMatch ? 100 : a.playedLastMatch ? 50 : 0) + a.goals * 8 + a.assists * 6 + a.appearances;
      const bScore = (b.startedLastMatch ? 100 : b.playedLastMatch ? 50 : 0) + b.goals * 8 + b.assists * 6 + b.appearances;
      return bScore - aScore;
    });

    // Ensure at least 1 GK + top outfielders per club + any high-appearance missed stars (for injury tracking)
    const gks = teamCandidates.filter((p) => p.position === 'GK').slice(0, 1);
    const outfield = teamCandidates
      .filter((p) => p.position !== 'GK' && !p.missedLastMatch)
      .slice(0, 6);
    const missedStars = teamCandidates
      .filter((p) => p.position !== 'GK' && p.missedLastMatch && p.appearances >= 5)
      .slice(0, 2);
    players.push(...gks, ...outfield, ...missedStars);
  }

  return {
    gameweek,
    seasonLabel,
    standings,
    matches,
    allUpcomingFixtures,
    players,
    fetchedAt: now.toISOString(),
  };
}

export function buildFixtureMapFromSnapshot(
  snapshot: LiveSuperLigSnapshot
): Map<string, PlayerFixture> {
  const map = new Map<string, PlayerFixture>();
  const standingByTeam = new Map(
    snapshot.standings.map((s) => [normalizeFoldedName(s.team), s])
  );

  for (const m of snapshot.allUpcomingFixtures) {
    const homeOppBlacklisted = isBlacklistedTeam(m.awayTeam);
    const awayOppBlacklisted = isBlacklistedTeam(m.homeTeam);

    if (!isBlacklistedTeam(m.homeTeam)) {
      const homeSt = standingByTeam.get(normalizeFoldedName(m.homeTeam));
      const oppSt = standingByTeam.get(normalizeFoldedName(m.awayTeam));
      const oppName = homeOppBlacklisted ? 'Lig Rakibi' : m.awayTeam;
      map.set(normalizeFoldedName(m.homeTeam), {
        opponent: oppName,
        opponentShort: homeOppBlacklisted ? 'LİG' : m.awayShort,
        isHome: true,
        fdr: homeOppBlacklisted ? 3 : m.fdrHome,
        opponentConcededLast5: oppSt
          ? Math.round((oppSt.goalsAgainst / Math.max(1, oppSt.gamesPlayed)) * 5)
          : homeSt
            ? 6
            : 6,
        opponentCardsLast5: 10,
      });
    }

    if (!isBlacklistedTeam(m.awayTeam)) {
      const oppSt = standingByTeam.get(normalizeFoldedName(m.homeTeam));
      const oppName = awayOppBlacklisted ? 'Lig Rakibi' : m.homeTeam;
      map.set(normalizeFoldedName(m.awayTeam), {
        opponent: oppName,
        opponentShort: awayOppBlacklisted ? 'LİG' : m.homeShort,
        isHome: false,
        fdr: awayOppBlacklisted ? 3 : m.fdrAway,
        opponentConcededLast5: oppSt
          ? Math.round((oppSt.goalsAgainst / Math.max(1, oppSt.gamesPlayed)) * 5)
          : 6,
        opponentCardsLast5: 10,
      });
    }
  }

  return map;
}

export function candidateToPlayer(
  cand: LivePlayerCandidate,
  fixtureMap: Map<string, PlayerFixture>
): Player {
  const fixture = fixtureMap.get(normalizeFoldedName(cand.team)) ?? {
    opponent: 'Lig Rakibi',
    opponentShort: 'LİG',
    isHome: true,
    fdr: 3 as const,
    opponentConcededLast5: 6,
    opponentCardsLast5: 10,
  };

  const status: Player['status'] = cand.suspendedLastMatchNote
    ? 'suspended'
    : cand.missedLastMatch
      ? 'doubtful'
      : 'available';

  const statusNote =
    cand.suspendedLastMatchNote ??
    (cand.missedLastMatch ? 'Son lig maçında oynamadı — durumu kontrol edilmeli' : undefined);

  return {
    id: cand.id,
    name: cand.name,
    team: cand.team,
    teamShort: cand.teamShort,
    position: cand.position,
    price: cand.price,
    ownership: cand.ownership,
    baseGoalsPer90: cand.baseGoalsPer90,
    baseAssistsPer90: cand.baseAssistsPer90,
    baseCleanSheetRate: cand.baseCleanSheetRate,
    baseSavesPer90: cand.baseSavesPer90,
    isPenaltyTaker: cand.isPenaltyTaker,
    isSetPieceTaker: cand.isSetPieceTaker,
    isAttackingDefender: cand.isAttackingDefender,
    status,
    ...(statusNote ? { statusNote } : {}),
    ceilingRating: cand.ceilingRating,
    nextFixture: fixture,
    customReasons: [
      `2026-27 sezonu: ${cand.appearances} maç, ${cand.goals} gol, ${cand.assists} asist${
        cand.startedLastMatch ? ' (son maçta ilk 11)' : ''
      }.`,
    ],
  };
}
