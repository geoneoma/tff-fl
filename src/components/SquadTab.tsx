'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns3,
  Copy,
  FileJson,
  Flame,
  Infinity as InfinityIcon,
  LayoutGrid,
  List,
  Shield,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import PitchView from '@/components/PitchView';
import PlayerCard from '@/components/PlayerCard';
import { GEMINI_DEEP_RESEARCH_PROMPT } from '@/lib/deepResearchPrompt';
import { STANDARD_BUDGET_LIMIT, TACTIC_DEFAULTS } from '@/lib/optimizer';
import { normalizeFoldedName } from '@/lib/playerPool';
import { RiskMode, ScoredPlayer, SquadResult, TacticalSquads } from '@/types/fantasy';

interface SquadTabProps {
  tacticalSquads: TacticalSquads;
  riskMode: RiskMode;
  unlimitedBudget: boolean;
  includeDoubtful: boolean;
  onRiskModeChange: (mode: RiskMode) => void;
  onToggleUnlimited: () => void;
  onToggleDoubtful: () => void;
  onSelectCaptain: (playerId: string) => void;
  onResetCaptain: () => void;
  hasCustomCaptain: boolean;
  onOpenJsonModal: (tab?: 'import' | 'prompt') => void;
  onLoadSampleData: () => void;
}

const TACTIC_META: Record<
  RiskMode,
  {
    icon: typeof Shield;
    accentText: string;
    activeCard: string;
    badgeBg: string;
  }
> = {
  balanced: {
    icon: Shield,
    accentText: 'text-[#00E676]',
    activeCard: 'border-[#00E676] bg-[#00E676]/10 ring-1 ring-[#00E676]/35',
    badgeBg: 'bg-[#00E676]/15 text-[#00E676]',
  },
  aggressive: {
    icon: TrendingUp,
    accentText: 'text-[#FF9F1C]',
    activeCard: 'border-[#FF9F1C] bg-[#FF9F1C]/10 ring-1 ring-[#FF9F1C]/35',
    badgeBg: 'bg-[#FF9F1C]/15 text-[#FF9F1C]',
  },
  all_in: {
    icon: Flame,
    accentText: 'text-[#FF5500]',
    activeCard: 'border-[#FF5500] bg-[#FF5500]/12 ring-1 ring-[#FF5500]/35',
    badgeBg: 'bg-[#FF5500]/15 text-[#FF5500]',
  },
};

function shortSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0];
}

export default function SquadTab({
  tacticalSquads,
  riskMode,
  unlimitedBudget,
  includeDoubtful,
  onRiskModeChange,
  onToggleUnlimited,
  onToggleDoubtful,
  onSelectCaptain,
  onResetCaptain,
  hasCustomCaptain,
  onOpenJsonModal,
  onLoadSampleData,
}: SquadTabProps) {
  const [viewMode, setViewMode] = useState<'pitch' | 'list' | 'compare'>('pitch');
  const [selectedPlayer, setSelectedPlayer] = useState<ScoredPlayer | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const squad: SquadResult = tacticalSquads[riskMode];
  const hasAnyData =
    tacticalSquads.balanced.starters.length > 0 ||
    tacticalSquads.aggressive.starters.length > 0 ||
    tacticalSquads.all_in.starters.length > 0;

  const captain = squad.starters.find((p) => p.id === squad.captainId) ?? squad.starters[0];
  const budgetPct = Math.min(100, Math.round((squad.totalCost / STANDARD_BUDGET_LIMIT) * 100));

  const balancedNames = useMemo(
    () => new Set(tacticalSquads.balanced.starters.map((p) => normalizeFoldedName(p.name))),
    [tacticalSquads.balanced.starters]
  );

  const diffFromBalanced = useMemo(() => {
    if (riskMode === 'balanced' || squad.starters.length === 0) return 0;
    return squad.starters.filter((p) => !balancedNames.has(normalizeFoldedName(p.name))).length;
  }, [riskMode, squad.starters, balancedNames]);

  const commonAcrossAllThree = useMemo(() => {
    const sets = (['balanced', 'aggressive', 'all_in'] as RiskMode[]).map(
      (m) => new Set(tacticalSquads[m].starters.map((p) => normalizeFoldedName(p.name)))
    );
    const common = new Set<string>();
    for (const name of sets[0]) {
      if (sets[1].has(name) && sets[2].has(name)) {
        common.add(name);
      }
    }
    return common;
  }, [tacticalSquads]);

  const handlePitchSelect = (player: ScoredPlayer) => {
    setSelectedPlayer(player);
    setTimeout(() => {
      const el = document.getElementById(`player-card-${player.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(GEMINI_DEEP_RESEARCH_PROMPT);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      onOpenJsonModal('prompt');
    }
  };

  if (!hasAnyData) {
    return (
      <div className="space-y-3.5">
        <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00E676]/30 bg-[#00E676]/10">
            <FileJson className="h-6 w-6 text-[#00E676]" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-[#F4F4F6]">
            Gemini Deep Research JSON&apos;unu Yükle
          </h2>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#9A9AA6]">
            Haftalık JSON dosyasını yüklediğinde veya <code className="text-[#00E676]">public/data/weekly-data.json</code>{' '}
            dosyasını güncellediğinde sana <strong className="text-[#F4F4F6]">3 farklı taktikle İlk 11</strong>{' '}
            ve <strong className="text-[#F4F4F6]">haftalık fikstür tahminleri</strong> otomatik çıkarılır.
          </p>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={() => onOpenJsonModal('import')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00E676] px-4 py-2.5 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
            >
              <FileJson className="h-4 w-4" />
              <span>JSON Dosyası Yükle / Yapıştır</span>
            </button>

            <button
              type="button"
              onClick={handleCopyPrompt}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-4 py-2.5 text-xs font-bold text-[#F4F4F6] transition hover:border-[#00E676]/45 active:scale-95"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-4 w-4 text-[#00E676]" />
                  <span className="text-[#00E676]">Prompt Kopyalandı!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-[#FF9F1C]" />
                  <span>Gemini Deep Research Promptunu Kopyala</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenJsonModal('prompt')}
                className="text-[11px] font-semibold text-[#9A9AA6] hover:text-[#F4F4F6]"
              >
                Promptu Görüntüle
              </button>
              <button
                type="button"
                onClick={onLoadSampleData}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#00E676] hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                <span>Örnek Hafta Verisiyle Dene</span>
              </button>
            </div>
          </div>
        </section>

        <div className="flex items-center gap-2 rounded-xl border border-[#24242C] bg-[#141418]/70 px-3 py-2 text-[10px] text-[#646472]">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
          <span>
            Kara Liste Kuralı Aktif: Amedspor futbolcuları fiyat ve formdan bağımsız olarak havuzdan tamamen dışlanmıştır.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* 3-Tactic Selector Strip */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#00E676]" />
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#F4F4F6]">
              3 Taktik İlk 11 Seçimi
            </h2>
          </div>
          <span className="text-[10px] text-[#9A9AA6]">
            {squad.source === 'imported' ? 'JSON Taktik' : 'xP Motoru'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(['balanced', 'aggressive', 'all_in'] as RiskMode[]).map((mode) => {
            const sq = tacticalSquads[mode];
            const meta = TACTIC_META[mode];
            const Icon = meta.icon;
            const isSelected = riskMode === mode;
            const cap = sq.starters.find((p) => p.id === sq.captainId) ?? sq.starters[0];
            const title = sq.tacticName ?? TACTIC_DEFAULTS[mode].name;

            return (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  onRiskModeChange(mode);
                  setSelectedPlayer(null);
                }}
                className={`flex flex-col items-start rounded-xl border p-2 text-left transition active:scale-[0.98] ${
                  isSelected
                    ? meta.activeCard
                    : 'border-[#24242C] bg-[#0A0A0C] hover:border-[#3A3A48]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.accentText}`} />
                  <span className="num rounded bg-[#141418] px-1 py-0.5 text-[9px] font-bold text-[#D0D0DA]">
                    {sq.formation}
                  </span>
                </div>

                <div className="mt-1.5 line-clamp-1 w-full text-[11px] font-extrabold text-[#F4F4F6]">
                  {title}
                </div>

                <div className="mt-1 flex w-full items-baseline justify-between gap-1">
                  <span className={`num text-xs font-extrabold ${meta.accentText}`}>
                    {sq.totalProjectedXP.toFixed(1)}
                  </span>
                  <span className="text-[9px] text-[#9A9AA6]">xP</span>
                </div>

                <div className="mt-0.5 w-full truncate text-[9px] text-[#9A9AA6]">
                  C: <span className="font-semibold text-[#F4F4F6]">{cap ? shortSurname(cap.name) : '—'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Tactic Summary, Budget & View Controls */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#F4F4F6]">
                {squad.tacticName ?? TACTIC_DEFAULTS[riskMode].name}
              </span>
              <span className="rounded-md border border-[#24242C] bg-[#0A0A0C] px-1.5 py-0.5 num text-[10px] font-bold text-[#00E676]">
                {squad.formation}
              </span>
              {riskMode !== 'balanced' && diffFromBalanced > 0 && (
                <span className="rounded-md bg-[#1B1B21] px-1.5 py-0.5 text-[9px] font-semibold text-[#FF9F1C]">
                  Dengeli 11&apos;den {diffFromBalanced} fark
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#9A9AA6]">
              {squad.tacticSummary ?? TACTIC_DEFAULTS[riskMode].defaultSummary}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleUnlimited}
            aria-pressed={unlimitedBudget}
            className={`flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
              unlimitedBudget
                ? 'border-[#00E676] bg-[#00E676] text-[#0A0A0C]'
                : 'border-[#24242C] bg-[#0A0A0C] text-[#F4F4F6] hover:border-[#00E676]/50'
            }`}
          >
            <InfinityIcon className="h-3.5 w-3.5" />
            <span>Limitsiz</span>
          </button>
        </div>

        {/* Non-blocking tactical warnings */}
        {squad.warnings && squad.warnings.length > 0 && (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-2.5 py-2 text-[10px] text-[#FFBF66]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
            <div className="space-y-0.5">
              {squad.warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          </div>
        )}

        {/* Budget Progress Bar */}
        {!unlimitedBudget && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9A9AA6]">
                Kadro Değeri:{' '}
                <strong className="num text-[#F4F4F6]">{squad.totalCost.toFixed(1)}M</strong>
              </span>
              <span className="text-[#9A9AA6]">
                Kalan:{' '}
                <strong className="num text-[#00E676]">{squad.remainingBudget.toFixed(1)}M</strong> /{' '}
                <span className="num">100.0M</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0A0A0C]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  squad.totalCost > STANDARD_BUDGET_LIMIT ? 'bg-[#FF9F1C]' : 'bg-[#00E676]'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2">
            <div className="text-[10px] text-[#9A9AA6]">Toplam xP (11+C)</div>
            <div className="num mt-0.5 text-lg font-extrabold text-[#00E676]">
              {squad.totalProjectedXP.toFixed(1)}
            </div>
          </div>
          <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2">
            <div className="text-[10px] text-[#9A9AA6]">Maliyet</div>
            <div className="num mt-0.5 text-lg font-extrabold text-[#F4F4F6]">
              {squad.totalCost.toFixed(1)}M
            </div>
          </div>
          <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#9A9AA6]">Kaptan (x2)</span>
              {hasCustomCaptain && (
                <button
                  type="button"
                  onClick={onResetCaptain}
                  className="text-[9px] font-semibold text-[#FF5500]"
                >
                  Sıfırla
                </button>
              )}
            </div>
            <div className="mt-0.5 truncate text-xs font-bold text-[#FF5500]">
              {captain?.name ? shortSurname(captain.name) : '—'}
            </div>
            <div className="num text-[10px] font-semibold text-[#9A9AA6]">
              +{(captain?.xP ?? 0).toFixed(1)} xP
            </div>
          </div>
        </div>

        {/* View Toggle & Doubtful filter */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#24242C] pt-2.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#9A9AA6]">
            <input
              type="checkbox"
              checked={includeDoubtful}
              onChange={onToggleDoubtful}
              className="h-3.5 w-3.5 rounded border-[#24242C] bg-[#0A0A0C] accent-[#00E676]"
            />
            <span>Şüpheli oyuncuları dahil et</span>
          </label>

          <div className="flex rounded-lg border border-[#24242C] bg-[#0A0A0C] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('pitch')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                viewMode === 'pitch'
                  ? 'bg-[#141418] text-[#00E676]'
                  : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Saha</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-[#141418] text-[#00E676]'
                  : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
              }`}
            >
              <List className="h-3 w-3" />
              <span>Liste</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compare')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                viewMode === 'compare'
                  ? 'bg-[#141418] text-[#00E676]'
                  : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
              }`}
            >
              <Columns3 className="h-3 w-3" />
              <span>3 Taktik</span>
            </button>
          </div>
        </div>
      </section>

      {viewMode === 'compare' ? (
        <section className="space-y-3">
          {(['balanced', 'aggressive', 'all_in'] as RiskMode[]).map((mode) => {
            const sq = tacticalSquads[mode];
            const meta = TACTIC_META[mode];
            const Icon = meta.icon;
            const cap = sq.starters.find((p) => p.id === sq.captainId) ?? sq.starters[0];
            return (
              <div
                key={mode}
                className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#24242C] pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-4 w-4 shrink-0 ${meta.accentText}`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-[#F4F4F6]">
                          {sq.tacticName ?? TACTIC_DEFAULTS[mode].name}
                        </span>
                        <span className="num rounded bg-[#0A0A0C] border border-[#24242C] px-1.5 py-0.5 text-[10px] font-bold text-[#F4F4F6]">
                          {sq.formation}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#9A9AA6]">
                        Kaptan: <strong className="text-[#FF5500]">{cap?.name ?? '—'}</strong> ·{' '}
                        <span className="num">{sq.totalCost.toFixed(1)}M</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`num text-base font-extrabold ${meta.accentText}`}>
                      {sq.totalProjectedXP.toFixed(1)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRiskModeChange(mode);
                        setViewMode('pitch');
                      }}
                      className="text-[10px] font-semibold text-[#9A9AA6] hover:text-[#00E676]"
                    >
                      Sahada Gör →
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 space-y-1">
                  {sq.starters.map((p) => {
                    const isCap = p.id === sq.captainId;
                    const isCommon = commonAcrossAllThree.has(normalizeFoldedName(p.name));
                    return (
                      <div
                        key={`${mode}-${p.id}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#24242C]/80 bg-[#0A0A0C] px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="w-7 shrink-0 text-[9px] font-bold text-[#00E676]">
                            {p.position}
                          </span>
                          <span className="truncate font-semibold text-[#F4F4F6]">{p.name}</span>
                          {isCap && (
                            <span className="shrink-0 rounded bg-[#FF5500] px-1 py-px text-[8px] font-extrabold text-[#0A0A0C]">
                              C
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[8px] font-bold ${
                              isCommon
                                ? 'bg-[#1B1B21] text-[#9A9AA6]'
                                : meta.badgeBg
                            }`}
                          >
                            {isCommon ? 'Ortak' : 'Taktik Farkı'}
                          </span>
                          <span className="w-10 text-right num font-bold text-[#00E676]">
                            {(isCap ? p.xP * 2 : p.xP).toFixed(1)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <>
          {viewMode === 'pitch' && (
            <PitchView
              starters={squad.starters}
              bench={squad.bench}
              captainId={squad.captainId}
              viceCaptainId={squad.viceCaptainId}
              selectedPlayerId={selectedPlayer?.id ?? null}
              onSelectPlayer={handlePitchSelect}
            />
          )}

          {/* Selected Player Quick Highlight */}
          {selectedPlayer && viewMode === 'pitch' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#00E676]">
                  Seçili Oyuncu Raporu
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPlayer(null)}
                  className="text-[11px] text-[#9A9AA6] hover:text-[#F4F4F6]"
                >
                  Tümünü Göster
                </button>
              </div>
              <PlayerCard
                player={selectedPlayer}
                isStarter={squad.starters.some((p) => p.id === selectedPlayer.id)}
                isCaptain={selectedPlayer.id === squad.captainId}
                isViceCaptain={selectedPlayer.id === squad.viceCaptainId}
                isHighlighted
                onMakeCaptain={onSelectCaptain}
              />
            </div>
          )}

          {/* Detailed Player Cards List */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#9A9AA6]">
                İlk 11 Analiz Kartları ({squad.starters.length})
              </h3>
              <span className="text-[10px] text-[#646472]">TFF FL Katsayı Sıralı</span>
            </div>

            {squad.starters.map((player) => (
              <PlayerCard
                key={player.id}
                player={player}
                isStarter
                isCaptain={player.id === squad.captainId}
                isViceCaptain={player.id === squad.viceCaptainId}
                isHighlighted={selectedPlayer?.id === player.id}
                onMakeCaptain={onSelectCaptain}
              />
            ))}

            {squad.bench.length > 0 && (
              <>
                <div className="flex items-center justify-between px-1 pt-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#9A9AA6]">
                    Yedekler ({squad.bench.length})
                  </h3>
                </div>

                {squad.bench.map((player) => (
                  <PlayerCard
                    key={player.id}
                    player={player}
                    isStarter={false}
                    isCaptain={false}
                    isViceCaptain={false}
                    isHighlighted={selectedPlayer?.id === player.id}
                  />
                ))}
              </>
            )}
          </section>
        </>
      )}

      {/* Blacklist Compliance Footer */}
      <div className="flex items-center gap-2 rounded-xl border border-[#24242C] bg-[#141418]/70 px-3 py-2 text-[10px] text-[#646472]">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
        <span>
          Kara Liste Kuralı Aktif: Amedspor futbolcuları fiyat ve formdan bağımsız olarak havuzdan tamamen dışlanmıştır.
        </span>
      </div>
    </div>
  );
}
