'use client';

import { useEffect, useMemo, useState } from 'react';
import BottomNav, { ActiveTab } from '@/components/BottomNav';
import CardRadarTab from '@/components/CardRadarTab';
import HeaderBar from '@/components/HeaderBar';
import NostradamusTab from '@/components/NostradamusTab';
import SettingsModal from '@/components/SettingsModal';
import SquadTab from '@/components/SquadTab';
import {
  CURRENT_GAMEWEEK,
  DEFAULT_FIXTURE_RADAR_ROWS,
  SUPER_LIG_PLAYERS,
} from '@/data/superLigSeed';
import { isBlacklistedTeam } from '@/lib/blacklist';
import { buildCardPlan } from '@/lib/cardPlanner';
import { parseAndMergeImportedJson } from '@/lib/jsonImporter';
import { optimizeSquad } from '@/lib/optimizer';
import {
  DEFAULT_APP_STATE,
  loadAppState,
  PersistedAppState,
  saveAppState,
} from '@/lib/storage';
import {
  ImportedPlayerOverride,
  Player,
  PlayerStatus,
  RiskMode,
  SquadResult,
  StandingsAnalysis,
  WeeklySyncData,
} from '@/types/fantasy';

function normalizeName(name: string): string {
  return name.toLocaleLowerCase('tr-TR').trim();
}

export default function HomePage() {
  const [state, setState] = useState<PersistedAppState>(DEFAULT_APP_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('squad');
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    setState(loadAppState());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveAppState(state);
  }, [state, hydrated]);

  // Apply fixture sync, imported player xP/status overrides, and injury radar to the pool
  const activePlayers = useMemo(() => {
    const injuryMap = new Map<string, { status: PlayerStatus; note: string }>();
    for (const report of state.weeklySync.injuries) {
      injuryMap.set(normalizeName(report.playerName), {
        status: report.status,
        note: report.note,
      });
    }

    const matchByTeam = new Map<
      string,
      { opponent: string; opponentShort: string; isHome: boolean; fdr: 1 | 2 | 3 | 4 | 5 }
    >();
    for (const match of state.weeklySync.matches) {
      matchByTeam.set(normalizeName(match.homeTeam), {
        opponent: match.awayTeam,
        opponentShort: match.awayTeam.slice(0, 3).toUpperCase(),
        isHome: true,
        fdr: match.fdrHome,
      });
      matchByTeam.set(normalizeName(match.awayTeam), {
        opponent: match.homeTeam,
        opponentShort: match.homeTeam.slice(0, 3).toUpperCase(),
        isHome: false,
        fdr: match.fdrAway,
      });
    }

    const overrideById = new Map<string, ImportedPlayerOverride>();
    const overrideByName = new Map<string, ImportedPlayerOverride>();
    for (const ov of state.importedPlayerOverrides ?? []) {
      if (ov.id) overrideById.set(ov.id, ov);
      if (ov.name) overrideByName.set(normalizeName(ov.name), ov);
    }

    const matchedKeys = new Set<string>();

    const updatedPool: Player[] = SUPER_LIG_PLAYERS.map((player) => {
      let nextPlayer: Player = player;

      const matchFixture = matchByTeam.get(normalizeName(player.team));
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

      const imported = overrideById.get(player.id) ?? overrideByName.get(normalizeName(player.name));
      if (imported) {
        if (imported.id) matchedKeys.add(`id:${imported.id}`);
        if (imported.name) matchedKeys.add(`name:${normalizeName(imported.name)}`);
        nextPlayer = {
          ...nextPlayer,
          ...(imported.price !== undefined ? { price: imported.price } : {}),
          ...(imported.ownership !== undefined ? { ownership: imported.ownership } : {}),
          ...(imported.xP !== undefined ? { xPOverride: imported.xP } : {}),
          ...(imported.status !== undefined ? { status: imported.status } : {}),
          ...(imported.statusNote !== undefined ? { statusNote: imported.statusNote } : {}),
          ...(imported.ceilingRating !== undefined ? { ceilingRating: imported.ceilingRating } : {}),
          ...(imported.isPenaltyTaker !== undefined ? { isPenaltyTaker: imported.isPenaltyTaker } : {}),
          ...(imported.isSetPieceTaker !== undefined ? { isSetPieceTaker: imported.isSetPieceTaker } : {}),
          ...(imported.isAttackingDefender !== undefined
            ? { isAttackingDefender: imported.isAttackingDefender }
            : {}),
          ...(imported.nextFixture
            ? {
                nextFixture: {
                  ...nextPlayer.nextFixture,
                  ...imported.nextFixture,
                },
              }
            : {}),
        };
      }

      const injury = injuryMap.get(normalizeName(nextPlayer.name));
      if (injury) {
        nextPlayer = {
          ...nextPlayer,
          status: injury.status,
          statusNote: injury.note,
        };
      }

      return nextPlayer;
    });

    // Append custom imported players not present in seed pool
    let extraIdx = 1;
    for (const ov of state.importedPlayerOverrides ?? []) {
      const idMatched = ov.id ? matchedKeys.has(`id:${ov.id}`) : false;
      const nameMatched = ov.name ? matchedKeys.has(`name:${normalizeName(ov.name)}`) : false;
      if (idMatched || nameMatched || !ov.team || !ov.position || isBlacklistedTeam(ov.team)) {
        continue;
      }
      const injury = injuryMap.get(normalizeName(ov.name));
      updatedPool.push({
        id: ov.id || `imported-p-${extraIdx++}`,
        name: ov.name,
        team: ov.team,
        teamShort: ov.teamShort || ov.team.slice(0, 3).toUpperCase(),
        position: ov.position,
        price: ov.price ?? 5.5,
        ownership: ov.ownership ?? 15,
        baseGoalsPer90: 0.25,
        baseAssistsPer90: 0.2,
        baseCleanSheetRate: 0.3,
        baseSavesPer90: 0,
        isPenaltyTaker: ov.isPenaltyTaker ?? false,
        isSetPieceTaker: ov.isSetPieceTaker ?? false,
        isAttackingDefender: ov.isAttackingDefender ?? false,
        status: injury?.status ?? ov.status ?? 'available',
        statusNote: injury?.note ?? ov.statusNote,
        ceilingRating: ov.ceilingRating ?? 78,
        ...(ov.xP !== undefined ? { xPOverride: ov.xP } : {}),
        nextFixture: {
          opponent: ov.nextFixture?.opponent ?? 'Rakip',
          opponentShort: ov.nextFixture?.opponentShort ?? 'RKP',
          isHome: ov.nextFixture?.isHome ?? true,
          fdr: ov.nextFixture?.fdr ?? 3,
          opponentConcededLast5: ov.nextFixture?.opponentConcededLast5 ?? 6,
          opponentCardsLast5: ov.nextFixture?.opponentCardsLast5 ?? 10,
        },
      });
    }

    return updatedPool;
  }, [state.weeklySync.injuries, state.weeklySync.matches, state.importedPlayerOverrides]);

  const squad: SquadResult = useMemo(() => {
    const importedSquad = !state.unlimitedBudget ? state.importedSquads?.[state.riskMode] : undefined;
    if (importedSquad && importedSquad.starters.length > 0) {
      const locked = state.lockedCaptainId
        ? importedSquad.starters.find((p) => p.id === state.lockedCaptainId)
        : undefined;
      if (!locked || locked.id === importedSquad.captainId) {
        return importedSquad;
      }
      const captainBonusXP = Math.round(locked.xP * 100) / 100;
      return {
        ...importedSquad,
        captainId: locked.id,
        viceCaptainId:
          importedSquad.viceCaptainId === locked.id
            ? importedSquad.captainId
            : importedSquad.viceCaptainId,
        captainBonusXP,
        totalProjectedXP: Math.round((importedSquad.starterXP + captainBonusXP) * 100) / 100,
      };
    }

    return optimizeSquad({
      players: activePlayers,
      riskMode: state.riskMode,
      unlimitedBudget: state.unlimitedBudget,
      includeDoubtful: state.includeDoubtful,
      lockedCaptainId: state.lockedCaptainId,
    });
  }, [
    activePlayers,
    state.riskMode,
    state.unlimitedBudget,
    state.includeDoubtful,
    state.lockedCaptainId,
    state.importedSquads,
  ]);

  const cardPlan = useMemo(() => {
    const rows = state.weeklySync.fixtureRadarRows ?? DEFAULT_FIXTURE_RADAR_ROWS;
    const basePlan = buildCardPlan(
      rows,
      state.cardInventory,
      state.weeklySync.gameweek || CURRENT_GAMEWEEK
    );
    if (!state.importedCardPlan) return basePlan;
    return {
      ...basePlan,
      ...state.importedCardPlan,
    };
  }, [
    state.weeklySync.fixtureRadarRows,
    state.weeklySync.gameweek,
    state.cardInventory,
    state.importedCardPlan,
  ]);

  const handleRiskModeChange = (riskMode: RiskMode) => {
    setState((prev) => ({ ...prev, riskMode, lockedCaptainId: null }));
  };

  const handleStandingsAnalyzed = (standingsAnalysis: StandingsAnalysis) => {
    setState((prev) => ({ ...prev, standingsAnalysis }));
  };

  const handleToggleUnlimited = () => {
    setState((prev) => ({ ...prev, unlimitedBudget: !prev.unlimitedBudget }));
  };

  const handleToggleDoubtful = () => {
    setState((prev) => ({ ...prev, includeDoubtful: !prev.includeDoubtful }));
  };

  const handleSelectCaptain = (playerId: string) => {
    setState((prev) => ({ ...prev, lockedCaptainId: playerId }));
  };

  const handleResetCaptain = () => {
    setState((prev) => ({ ...prev, lockedCaptainId: null }));
  };

  const handleToggleCardUsed = (card: 'tripleCaptain' | 'unlimitedBudget') => {
    const gw = state.weeklySync.gameweek || CURRENT_GAMEWEEK;
    setState((prev) => {
      if (card === 'tripleCaptain') {
        return {
          ...prev,
          cardInventory: {
            ...prev.cardInventory,
            tripleCaptainUsedGw: prev.cardInventory.tripleCaptainUsedGw === null ? gw : null,
          },
        };
      }
      return {
        ...prev,
        cardInventory: {
          ...prev.cardInventory,
          unlimitedBudgetUsedGw: prev.cardInventory.unlimitedBudgetUsedGw === null ? gw : null,
        },
      };
    });
  };

  const handleTriggerMidSeasonReset = () => {
    setState((prev) => ({
      ...prev,
      cardInventory: {
        tripleCaptainUsedGw: null,
        unlimitedBudgetUsedGw: null,
        secondHalfResetDone: true,
      },
    }));
  };

  const handleSyncComplete = (weeklySync: WeeklySyncData) => {
    setState((prev) => ({
      ...prev,
      importedSquads: undefined,
      weeklySync: {
        ...weeklySync,
        fixtureRadarRows:
          weeklySync.fixtureRadarRows ??
          prev.weeklySync.fixtureRadarRows ??
          DEFAULT_FIXTURE_RADAR_ROWS,
      },
    }));
  };

  const handleImportJson = (
    rawJson: string
  ): { ok: true; updatedSections: string[] } | { ok: false; error: string } => {
    try {
      const { nextState, updatedSections } = parseAndMergeImportedJson(rawJson, state);
      saveAppState(nextState);
      setState(nextState);
      return { ok: true, updatedSections };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'JSON verisi ayrıştırılamadı.',
      };
    }
  };

  const handleSaveApiKey = (apiKey: string) => {
    setState((prev) => ({ ...prev, apiKey }));
  };

  const handleResetAllData = () => {
    setState(DEFAULT_APP_STATE);
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
  };

  return (
    <div className="min-h-dvh bg-[#0A0A0C]">
      <HeaderBar
        gameweek={state.weeklySync.gameweek || CURRENT_GAMEWEEK}
        riskMode={state.riskMode}
        hasApiKey={Boolean(state.apiKey)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-[480px] px-3.5 pt-3.5 pb-24">
        {activeTab === 'squad' && (
          <SquadTab
            apiKey={state.apiKey}
            squad={squad}
            riskMode={state.riskMode}
            unlimitedBudget={state.unlimitedBudget}
            includeDoubtful={state.includeDoubtful}
            standingsAnalysis={state.standingsAnalysis}
            onRiskModeChange={handleRiskModeChange}
            onToggleUnlimited={handleToggleUnlimited}
            onToggleDoubtful={handleToggleDoubtful}
            onStandingsAnalyzed={handleStandingsAnalyzed}
            onSelectCaptain={handleSelectCaptain}
            onResetCaptain={handleResetCaptain}
            hasCustomCaptain={Boolean(state.lockedCaptainId)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {activeTab === 'radar' && (
          <CardRadarTab
            currentGameweek={state.weeklySync.gameweek || CURRENT_GAMEWEEK}
            inventory={state.cardInventory}
            plan={cardPlan}
            onToggleCardUsed={handleToggleCardUsed}
            onTriggerMidSeasonReset={handleTriggerMidSeasonReset}
          />
        )}

        {activeTab === 'nostradamus' && (
          <NostradamusTab
            apiKey={state.apiKey}
            riskMode={state.riskMode}
            weeklySync={state.weeklySync}
            onSyncComplete={handleSyncComplete}
            onImportJson={handleImportJson}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={setActiveTab} />

      <SettingsModal
        key={settingsOpen ? 'open' : 'closed'}
        isOpen={settingsOpen}
        apiKey={state.apiKey}
        onSaveApiKey={handleSaveApiKey}
        onResetAllData={handleResetAllData}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
