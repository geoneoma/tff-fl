'use client';

import { useState } from 'react';
import { FileJson, Infinity as InfinityIcon, LayoutGrid, List, ShieldAlert } from 'lucide-react';
import PitchView from '@/components/PitchView';
import PlayerCard from '@/components/PlayerCard';
import StandingsRiskPanel from '@/components/StandingsRiskPanel';
import { STANDARD_BUDGET_LIMIT } from '@/lib/optimizer';
import { RiskMode, ScoredPlayer, SquadResult, StandingsAnalysis } from '@/types/fantasy';

interface SquadTabProps {
  apiKey: string;
  squad: SquadResult;
  riskMode: RiskMode;
  unlimitedBudget: boolean;
  includeDoubtful: boolean;
  standingsAnalysis: StandingsAnalysis | null;
  onRiskModeChange: (mode: RiskMode) => void;
  onToggleUnlimited: () => void;
  onToggleDoubtful: () => void;
  onStandingsAnalyzed: (analysis: StandingsAnalysis) => void;
  onSelectCaptain: (playerId: string) => void;
  onResetCaptain: () => void;
  hasCustomCaptain: boolean;
  onOpenSettings: () => void;
  onGoToJsonImport?: () => void;
}

export default function SquadTab({
  apiKey,
  squad,
  riskMode,
  unlimitedBudget,
  includeDoubtful,
  standingsAnalysis,
  onRiskModeChange,
  onToggleUnlimited,
  onToggleDoubtful,
  onStandingsAnalyzed,
  onSelectCaptain,
  onResetCaptain,
  hasCustomCaptain,
  onOpenSettings,
  onGoToJsonImport,
}: SquadTabProps) {
  const [viewMode, setViewMode] = useState<'pitch' | 'list'>('pitch');
  const [selectedPlayer, setSelectedPlayer] = useState<ScoredPlayer | null>(null);

  const captain = squad.starters.find((p) => p.id === squad.captainId) ?? squad.starters[0];
  const budgetPct = Math.min(100, Math.round((squad.totalCost / STANDARD_BUDGET_LIMIT) * 100));

  const handlePitchSelect = (player: ScoredPlayer) => {
    setSelectedPlayer(player);
    setTimeout(() => {
      const el = document.getElementById(`player-card-${player.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  return (
    <div className="space-y-3.5">
      <StandingsRiskPanel
        apiKey={apiKey}
        riskMode={riskMode}
        standingsAnalysis={standingsAnalysis}
        onRiskModeChange={onRiskModeChange}
        onStandingsAnalyzed={onStandingsAnalyzed}
        onOpenSettings={onOpenSettings}
      />

      {/* Budget Mode Toggle & KPI Strip */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[#F4F4F6]">Bütçe Optimizasyonu</span>
              <span className="rounded-md bg-[#0A0A0C] border border-[#24242C] px-1.5 py-0.5 num text-[10px] font-bold text-[#00E676]">
                {squad.formation}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9A9AA6]">
              {unlimitedBudget
                ? '100M sınırı kaldırıldı — Ligin en yüksek xP yıldızları.'
                : `100M bütçe içinde 2 KL · 5 DEF · 5 OS · 3 FV`}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleUnlimited}
            aria-pressed={unlimitedBudget}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
              unlimitedBudget
                ? 'border-[#00E676] bg-[#00E676] text-[#0A0A0C]'
                : 'border-[#24242C] bg-[#0A0A0C] text-[#F4F4F6] hover:border-[#00E676]/50'
            }`}
          >
            <InfinityIcon className="h-4 w-4" />
            <span>Limitsiz (∞)</span>
          </button>
        </div>

        {/* Budget Progress Bar */}
        {!unlimitedBudget && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9A9AA6]">
                Kullanılan: <strong className="num text-[#F4F4F6]">{squad.totalCost.toFixed(1)}M</strong>
              </span>
              <span className="text-[#9A9AA6]">
                Kalan:{' '}
                <strong className="num text-[#00E676]">{squad.remainingBudget.toFixed(1)}M</strong> /{' '}
                <span className="num">100.0M</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0A0A0C]">
              <div
                className="h-full rounded-full bg-[#00E676] transition-all duration-300"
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
            <div className="text-[10px] text-[#9A9AA6]">Kadro Değeri</div>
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
              {captain?.name ? captain.name.split(' ').slice(-1)[0] : '—'}
            </div>
            <div className="num text-[10px] font-semibold text-[#9A9AA6]">
              +{(captain?.xP ?? 0).toFixed(1)} xP
            </div>
          </div>
        </div>

        {/* View Toggle & Doubtful filter */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#24242C] pt-2.5">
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
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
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
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-[#141418] text-[#00E676]'
                  : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
              }`}
            >
              <List className="h-3 w-3" />
              <span>Liste</span>
            </button>
          </div>
        </div>
      </section>

      {squad.starters.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#2A2A35] bg-[#141418] p-5 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-[#24242C] bg-[#0A0A0C]">
            <FileJson className="h-5 w-5 text-[#FF5500]" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[#F4F4F6]">Oyuncu Havuzu Boş</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-[#9A9AA6]">
            Nostradamus sekmesinden <strong className="text-[#F4F4F6]">JSON İçe Aktar</strong> ile
            güncel haftalık analiz verisini yapıştırarak ilk 11 ve xP hesaplamasını başlat.
          </p>
          {onGoToJsonImport && (
            <button
              type="button"
              onClick={onGoToJsonImport}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-[#00E676] px-4 py-2 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>JSON İçe Aktar&apos;a Git</span>
            </button>
          )}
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

          {/* Selected Player Quick Highlight or Full List */}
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
                <div className="pt-2 flex items-center justify-between px-1">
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
