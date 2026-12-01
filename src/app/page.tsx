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
} from '@/data/superLigSeed';
import { buildCardPlan } from '@/lib/cardPlanner';
import { parseAndMergeImportedJson } from '@/lib/jsonImporter';
import { optimizeSquad } from '@/lib/optimizer';
import { buildActivePlayersPool } from '@/lib/playerPool';
import {
  DEFAULT_APP_STATE,
  loadAppState,
  PersistedAppState,
  saveAppState,
} from '@/lib/storage';
import {
  RiskMode,
  SquadResult,
  StandingsAnalysis,
  WeeklySyncData,
} from '@/types/fantasy';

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

  // Build active pool solely from imported JSON / live data (no static dummy players)
  const activePlayers = useMemo(
    () =>
      buildActivePlayersPool({
        basePlayers: [],
        matches: state.weeklySync.matches,
        injuries: state.weeklySync.injuries,
        playerOverrides: state.importedPlayerOverrides,
        captainCandidates: state.weeklySync.captainCandidates,
      }),
    [
      state.weeklySync.matches,
      state.weeklySync.injuries,
      state.importedPlayerOverrides,
      state.weeklySync.captainCandidates,
    ]
  );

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
            onGoToJsonImport={() => setActiveTab('nostradamus')}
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
