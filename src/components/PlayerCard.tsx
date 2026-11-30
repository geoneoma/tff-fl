'use client';

import { Crown, Info } from 'lucide-react';
import { ScoredPlayer } from '@/types/fantasy';

interface PlayerCardProps {
  player: ScoredPlayer;
  isStarter: boolean;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isHighlighted?: boolean;
  onMakeCaptain?: (playerId: string) => void;
}

const FDR_BADGE: Record<number, string> = {
  1: 'border-[#00E676]/50 bg-[#00E676]/15 text-[#00E676]',
  2: 'border-[#00E676]/35 bg-[#00E676]/10 text-[#69F0AE]',
  3: 'border-[#FF9F1C]/40 bg-[#FF9F1C]/10 text-[#FF9F1C]',
  4: 'border-[#FF5500]/40 bg-[#FF5500]/10 text-[#FF784E]',
  5: 'border-[#FF5500]/60 bg-[#FF5500]/20 text-[#FF5500]',
};

const RISK_TAG_STYLE: Record<ScoredPlayer['riskTag'], string> = {
  Banko: 'border-[#00E676]/35 bg-[#00E676]/10 text-[#00E676]',
  Dengeli: 'border-[#3A3A48] bg-[#1B1B21] text-[#D0D0DA]',
  Differential: 'border-[#FF9F1C]/40 bg-[#FF9F1C]/10 text-[#FF9F1C]',
  'Yüksek Risk': 'border-[#FF5500]/45 bg-[#FF5500]/15 text-[#FF5500]',
};

export default function PlayerCard({
  player,
  isStarter,
  isCaptain,
  isViceCaptain,
  isHighlighted = false,
  onMakeCaptain,
}: PlayerCardProps) {
  const effectiveXP = isCaptain ? player.xP * 2 : player.xP;

  return (
    <article
      id={`player-card-${player.id}`}
      className={`rounded-2xl border bg-[#141418] p-3 transition ${
        isHighlighted
          ? 'border-[#00E676] ring-1 ring-[#00E676]/30'
          : 'border-[#24242C]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-[#24242C] bg-[#0A0A0C] px-1.5 py-0.5 text-[10px] font-bold text-[#00E676]">
              {player.position}
            </span>
            <h3 className="truncate text-sm font-bold text-[#F4F4F6]">{player.name}</h3>
            {isCaptain && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FF5500] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0A0A0C]">
                <Crown className="h-2.5 w-2.5" /> KAPTAN x2
              </span>
            )}
            {isViceCaptain && !isCaptain && (
              <span className="rounded-full border border-[#3E3E4A] bg-[#1B1B21] px-1.5 py-0.5 text-[9px] font-bold text-[#9A9AA6]">
                2. KAPTAN
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9A9AA6]">
            <span className="font-semibold text-[#F4F4F6]">{player.team}</span>
            <span className="text-[#24242C]">•</span>
            <span className="num font-semibold text-[#F4F4F6]">{player.price.toFixed(1)}M</span>
            <span className="text-[#24242C]">•</span>
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                FDR_BADGE[player.nextFixture.fdr]
              }`}
            >
              {player.nextFixture.opponent} ({player.nextFixture.isHome ? 'E' : 'D'}) · FDR{' '}
              <span className="num">{player.nextFixture.fdr}</span>
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="rounded-xl border border-[#00E676]/35 bg-[#00E676]/10 px-2.5 py-1">
            <div className="text-[9px] font-semibold uppercase text-[#9A9AA6]">
              {isCaptain ? 'Kaptan xP' : 'Beklenen xP'}
            </div>
            <div className="num text-base font-extrabold text-[#00E676] leading-tight">
              {effectiveXP.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* Micro Tags */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
              RISK_TAG_STYLE[player.riskTag]
            }`}
          >
            {player.riskTag} (<span className="num">%{player.ownership}</span>)
          </span>

          {player.isPenaltyTaker && (
            <span className="rounded-md border border-[#FF5500]/40 bg-[#FF5500]/10 px-1.5 py-0.5 text-[9px] font-bold text-[#FF8A50]">
              PENALTICI
            </span>
          )}
          {player.isSetPieceTaker && (
            <span className="rounded-md border border-[#00E676]/30 bg-[#00E676]/10 px-1.5 py-0.5 text-[9px] font-bold text-[#00E676]">
              DURAN TOP
            </span>
          )}
          {player.position === 'DEF' && player.isAttackingDefender && (
            <span className="rounded-md border border-[#24242C] bg-[#0A0A0C] px-1.5 py-0.5 text-[9px] font-bold text-[#D0D0DA]">
              6p GOL / 4p CS
            </span>
          )}
        </div>

        {isStarter && !isCaptain && onMakeCaptain && (
          <button
            type="button"
            onClick={() => onMakeCaptain(player.id)}
            className="rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2 py-1 text-[10px] font-semibold text-[#9A9AA6] transition hover:border-[#FF5500]/50 hover:text-[#FF5500] active:scale-95"
          >
            Kaptan Yap
          </button>
        )}
      </div>

      {/* Why Selected */}
      <div className="mt-2.5 rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2.5">
        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#9A9AA6]">
          <Info className="h-3 w-3 text-[#00E676]" />
          <span>Neden Seçildi?</span>
          <span className="ml-auto num text-[10px] font-medium text-[#646472]">
            Eşleşme {player.matchupScore}/100
          </span>
        </div>
        <ul className="mt-1.5 space-y-1">
          {player.reasons.map((reason, idx) => (
            <li key={idx} className="text-[11px] leading-snug text-[#C6C6D0]">
              • {reason}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
