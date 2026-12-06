'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import BottomNav, { ActiveTab } from '@/components/BottomNav';
import HeaderBar from '@/components/HeaderBar';
import JsonImportModal from '@/components/JsonImportModal';
import NostradamusTab from '@/components/NostradamusTab';
import SquadTab from '@/components/SquadTab';
import { CURRENT_GAMEWEEK } from '@/data/superLigSeed';
import { SAMPLE_DEEP_RESEARCH_JSON } from '@/lib/deepResearchPrompt';
import { parseAndMergeImportedJson, previewImportedJson } from '@/lib/jsonImporter';
import { buildThreeTacticalSquads } from '@/lib/optimizer';
import { buildActivePlayersPool } from '@/lib/playerPool';
import {
  computeJsonHash,
  DEFAULT_APP_STATE,
  loadAppState,
  PersistedAppState,
  saveAppState,
} from '@/lib/storage';
import { RiskMode, TacticalSquads } from '@/types/fantasy';

export default function HomePage() {
  const [state, setState] = useState<PersistedAppState>(DEFAULT_APP_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('squad');
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonModalTab, setJsonModalTab] = useState<'import' | 'prompt'>('import');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadAppState();
    setState(loaded);
    setHydrated(true);

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/data/weekly-data.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const text = await res.text();
        if (!text.trim()) return;
        const hash = computeJsonHash(text);
        if (hash === loaded.lastSyncedFileHash) return;

        const check = previewImportedJson(text);
        if (!check.ok) return;
        const { summary } = check;
        if (
          summary.matchCount === 0 &&
          summary.tacticCount === 0 &&
          summary.playerCount === 0 &&
          summary.injuryCount === 0
        ) {
          return;
        }

        const { nextState, updatedSections } = parseAndMergeImportedJson(text, loaded);
        const syncedState: PersistedAppState = {
          ...nextState,
          lastSyncedFileHash: hash,
        };
        if (cancelled) return;
        saveAppState(syncedState);
        setState(syncedState);
        setToastMsg(
          `Proje JSON dosyası güncellendi: ${updatedSections.join(', ')}`
        );
      } catch {
        // Ignore network/offline errors on static file probe
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveAppState(state);
  }, [state, hydrated]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 5000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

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

  const tacticalSquads: TacticalSquads = useMemo(
    () =>
      buildThreeTacticalSquads({
        players: activePlayers,
        importedSquads: state.importedSquads,
        unlimitedBudget: state.unlimitedBudget,
        includeDoubtful: state.includeDoubtful,
        lockedCaptains: {
          [state.riskMode]: state.lockedCaptainId,
        },
      }),
    [
      activePlayers,
      state.importedSquads,
      state.unlimitedBudget,
      state.includeDoubtful,
      state.riskMode,
      state.lockedCaptainId,
    ]
  );

  const hasData =
    tacticalSquads.balanced.starters.length > 0 ||
    tacticalSquads.aggressive.starters.length > 0 ||
    tacticalSquads.all_in.starters.length > 0 ||
    state.weeklySync.matches.length > 0;

  const handleOpenJsonModal = (tab: 'import' | 'prompt' = 'import') => {
    setJsonModalTab(tab);
    setJsonModalOpen(true);
  };

  const handleRiskModeChange = (riskMode: RiskMode) => {
    setState((prev) => ({ ...prev, riskMode, lockedCaptainId: null }));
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

  const handleImportJson = (
    rawJson: string
  ): { ok: true; updatedSections: string[] } | { ok: false; error: string } => {
    try {
      const { nextState, updatedSections } = parseAndMergeImportedJson(rawJson, state);
      saveAppState(nextState);
      setState(nextState);
      setToastMsg(`JSON güncellendi: ${updatedSections.join(', ')}`);
      return { ok: true, updatedSections };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'JSON verisi ayrıştırılamadı.',
      };
    }
  };

  const handleLoadSampleData = () => {
    handleImportJson(SAMPLE_DEEP_RESEARCH_JSON);
  };

  const handleSyncFromProjectFile = async (): Promise<
    { ok: true; message: string } | { ok: false; error: string }
  > => {
    try {
      const res = await fetch(`/data/weekly-data.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        return { ok: false, error: 'public/data/weekly-data.json dosyası okunamadı.' };
      }
      const text = await res.text();
      const check = previewImportedJson(text);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      const { summary } = check;
      if (
        summary.matchCount === 0 &&
        summary.tacticCount === 0 &&
        summary.playerCount === 0 &&
        summary.injuryCount === 0
      ) {
        return {
          ok: false,
          error:
            'public/data/weekly-data.json şu an boş görünüyor. Gemini Deep Research JSON çıktısını dosyaya kaydedip tekrar dene.',
        };
      }

      const { nextState, updatedSections } = parseAndMergeImportedJson(text, state);
      const syncedState: PersistedAppState = {
        ...nextState,
        lastSyncedFileHash: computeJsonHash(text),
      };
      saveAppState(syncedState);
      setState(syncedState);
      setToastMsg(`Proje JSON dosyası yüklendi: ${updatedSections.join(', ')}`);
      return { ok: true, message: updatedSections.join(', ') };
    } catch {
      return { ok: false, error: 'Proje JSON dosyasına erişilemedi.' };
    }
  };

  const handleResetAllData = () => {
    setState(DEFAULT_APP_STATE);
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
    setToastMsg('Tüm kayıtlı veriler sıfırlandı.');
  };

  return (
    <div className="min-h-dvh bg-[#0A0A0C]">
      <HeaderBar
        gameweek={state.weeklySync.gameweek || CURRENT_GAMEWEEK}
        hasData={hasData}
        riskMode={state.riskMode}
        onOpenJsonModal={handleOpenJsonModal}
      />

      <main className="mx-auto max-w-[480px] px-3.5 pt-3.5 pb-24">
        {toastMsg && (
          <div className="mb-3 flex items-start justify-between gap-2 rounded-xl border border-[#00E676]/45 bg-[#00E676]/12 px-3 py-2 text-[11px] text-[#00E676]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{toastMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label="Bildirimi kapat"
              className="shrink-0 text-[#00E676]/80 hover:text-[#00E676]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'squad' && (
          <SquadTab
            tacticalSquads={tacticalSquads}
            riskMode={state.riskMode}
            unlimitedBudget={state.unlimitedBudget}
            includeDoubtful={state.includeDoubtful}
            onRiskModeChange={handleRiskModeChange}
            onToggleUnlimited={handleToggleUnlimited}
            onToggleDoubtful={handleToggleDoubtful}
            onSelectCaptain={handleSelectCaptain}
            onResetCaptain={handleResetCaptain}
            hasCustomCaptain={Boolean(state.lockedCaptainId)}
            onOpenJsonModal={handleOpenJsonModal}
            onLoadSampleData={handleLoadSampleData}
          />
        )}

        {activeTab === 'fixtures' && (
          <NostradamusTab
            weeklySync={state.weeklySync}
            onOpenJsonModal={handleOpenJsonModal}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={setActiveTab} />

      <JsonImportModal
        isOpen={jsonModalOpen}
        initialTab={jsonModalTab}
        currentRawJson={state.lastRawJson}
        onClose={() => setJsonModalOpen(false)}
        onApplyJson={handleImportJson}
        onSyncFromProjectFile={handleSyncFromProjectFile}
        onResetAllData={handleResetAllData}
      />
    </div>
  );
}
