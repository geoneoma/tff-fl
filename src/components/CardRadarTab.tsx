'use client';

import { AlertTriangle, CalendarRange, CheckCircle2, Crown, Infinity as InfinityIcon, RotateCcw, ShieldCheck } from 'lucide-react';
import { MID_SEASON_RESET_GW } from '@/data/superLigSeed';
import { CardInventory, CardPlanRecommendation } from '@/types/fantasy';

interface CardRadarTabProps {
  currentGameweek: number;
  inventory: CardInventory;
  plan: CardPlanRecommendation;
  onToggleCardUsed: (card: 'tripleCaptain' | 'unlimitedBudget') => void;
  onTriggerMidSeasonReset: () => void;
}

const FDR_CELL_CLASS: Record<number, string> = {
  1: 'border-[#00E676]/55 bg-[#00E676]/20 text-[#00E676]',
  2: 'border-[#00E676]/30 bg-[#00E676]/10 text-[#69F0AE]',
  3: 'border-[#FF9F1C]/35 bg-[#FF9F1C]/10 text-[#FF9F1C]',
  4: 'border-[#FF5500]/40 bg-[#FF5500]/12 text-[#FF784E]',
  5: 'border-[#FF5500]/65 bg-[#FF5500]/22 text-[#FF5500]',
};

export default function CardRadarTab({
  currentGameweek,
  inventory,
  plan,
  onToggleCardUsed,
  onTriggerMidSeasonReset,
}: CardRadarTabProps) {
  const hasTriple = inventory.tripleCaptainUsedGw === null;
  const hasUnlimited = inventory.unlimitedBudgetUsedGw === null;
  const weeksToReset = Math.max(0, MID_SEASON_RESET_GW - currentGameweek);

  return (
    <div className="space-y-3.5">
      {/* Zero Cash Policy Header */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#00E676]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
              Ücretsiz Menajer Kartı Envanteri
            </h2>
          </div>
          <span className="rounded-full border border-[#00E676]/40 bg-[#00E676]/10 px-2 py-0.5 text-[10px] font-bold text-[#00E676]">
            0 TL · Sıfır Nakit
          </span>
        </div>

        <p className="mt-1 text-[11px] text-[#9A9AA6]">
          Ücretli kart satın alımı önerilmez. Planlama yalnızca mevcut ücretsiz haklara ve 16. hafta devre arası sıfırlamasına göre yapılır.
        </p>

        {/* 2 Free Cards */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl border p-3 transition ${
              hasTriple
                ? 'border-[#FF5500]/45 bg-[#0A0A0C]'
                : 'border-[#24242C] bg-[#0A0A0C]/60 opacity-75'
            }`}
          >
            <div className="flex items-center justify-between">
              <Crown className={`h-4 w-4 ${hasTriple ? 'text-[#FF5500]' : 'text-[#646472]'}`} />
              <span
                className={`num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  hasTriple
                    ? 'bg-[#FF5500]/15 text-[#FF5500]'
                    : 'bg-[#141418] text-[#646472]'
                }`}
              >
                {hasTriple ? '1x HAZIR' : `H${inventory.tripleCaptainUsedGw} KULLANILDI`}
              </span>
            </div>
            <div className="mt-2 text-xs font-bold text-[#F4F4F6]">Tripleks Kaptan (x3)</div>
            <div className="mt-0.5 text-[10px] text-[#9A9AA6]">
              Öneri:{' '}
              <span className="num font-bold text-[#F4F4F6]">
                {plan.tripleCaptainWeek ? `${plan.tripleCaptainWeek}. Hafta` : '2. Yarı'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onToggleCardUsed('tripleCaptain')}
              className="mt-2.5 w-full rounded-lg border border-[#24242C] bg-[#141418] py-1.5 text-[10px] font-semibold text-[#D0D0DA] transition hover:border-[#3A3A48] active:scale-95"
            >
              {hasTriple ? 'Kullanıldı İşaretle' : 'Geri Al (Mevcut Yap)'}
            </button>
          </div>

          <div
            className={`rounded-xl border p-3 transition ${
              hasUnlimited
                ? 'border-[#00E676]/45 bg-[#0A0A0C]'
                : 'border-[#24242C] bg-[#0A0A0C]/60 opacity-75'
            }`}
          >
            <div className="flex items-center justify-between">
              <InfinityIcon
                className={`h-4 w-4 ${hasUnlimited ? 'text-[#00E676]' : 'text-[#646472]'}`}
              />
              <span
                className={`num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  hasUnlimited
                    ? 'bg-[#00E676]/15 text-[#00E676]'
                    : 'bg-[#141418] text-[#646472]'
                }`}
              >
                {hasUnlimited ? '1x HAZIR' : `H${inventory.unlimitedBudgetUsedGw} KULLANILDI`}
              </span>
            </div>
            <div className="mt-2 text-xs font-bold text-[#F4F4F6]">Limitsiz Bütçe (∞)</div>
            <div className="mt-0.5 text-[10px] text-[#9A9AA6]">
              Öneri:{' '}
              <span className="num font-bold text-[#F4F4F6]">
                {plan.unlimitedBudgetWeek ? `${plan.unlimitedBudgetWeek}. Hafta` : '2. Yarı'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onToggleCardUsed('unlimitedBudget')}
              className="mt-2.5 w-full rounded-lg border border-[#24242C] bg-[#141418] py-1.5 text-[10px] font-semibold text-[#D0D0DA] transition hover:border-[#3A3A48] active:scale-95"
            >
              {hasUnlimited ? 'Kullanıldı İşaretle' : 'Geri Al (Mevcut Yap)'}
            </button>
          </div>
        </div>

        {/* Week 16 Mid-Season Reset Bar */}
        <div className="mt-3 rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#F4F4F6]">
              16. Hafta Devre Arası Sıfırlama Sayacı
            </span>
            <span className="num font-bold text-[#00E676]">
              {weeksToReset > 0 ? `${weeksToReset} Hafta Kaldı` : 'Sıfırlama Aktif'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {[13, 14, 15, 16].map((gw) => (
              <div
                key={gw}
                className={`rounded-md py-1 text-center num text-[10px] font-bold ${
                  gw === MID_SEASON_RESET_GW
                    ? 'border border-[#FF9F1C]/50 bg-[#FF9F1C]/15 text-[#FF9F1C]'
                    : gw === currentGameweek
                      ? 'border border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                      : 'border border-[#24242C] bg-[#141418] text-[#9A9AA6]'
                }`}
              >
                {gw === MID_SEASON_RESET_GW ? `H${gw} RESET` : `H${gw}`}
              </div>
            ))}
          </div>
          {(!hasTriple || !hasUnlimited) && (
            <button
              type="button"
              onClick={onTriggerMidSeasonReset}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#00E676]/35 bg-[#00E676]/10 py-1.5 text-[10px] font-bold text-[#00E676] transition hover:bg-[#00E676]/20"
            >
              <RotateCcw className="h-3 w-3" />
              <span>16. Hafta Sıfırlamasını Uygula (1x x3 + 1x ∞ Yenile)</span>
            </button>
          )}
        </div>
      </section>

      {/* Strategic Recommendation Banner */}
      <section className="rounded-2xl border border-[#00E676]/40 bg-[#141418] p-3.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#00E676]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>4 Haftalık Optimal Kart Zamanlaması</span>
        </div>
        <h3 className="mt-1.5 text-base font-extrabold tracking-tight text-[#F4F4F6]">
          {plan.headline}
        </h3>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[#C6C6D0]">{plan.rationale}</p>

        {plan.preResetWarning && (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 p-2.5 text-[11px] text-[#FFBF66]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
            <span>{plan.preResetWarning}</span>
          </div>
        )}
      </section>

      {/* Weekly Comparison Matrix */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <CalendarRange className="h-4 w-4 text-[#00E676]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
              Büyük 4’lü Fikstür Matrisi
            </h3>
          </div>
          <span className="text-[10px] text-[#646472]">FDR 1 (Kolay) → 5 (Zor)</span>
        </div>

        {/* Matrix Grid */}
        {plan.matrixRows.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-4 text-center text-[11px] text-[#9A9AA6]">
            Fikstür matrisi verisi henüz yüklenmedi. Nostradamus sekmesinden <strong className="text-[#F4F4F6]">JSON İçe Aktar</strong> ile <code className="text-[#00E676]">fixtureRadarRows</code> ekleyebilirsin.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto no-scrollbar">
          <table className="w-full min-w-[360px] border-separate border-spacing-1 text-left">
            <thead>
              <tr>
                <th className="py-1 text-[10px] font-bold text-[#9A9AA6]">Takım</th>
                {plan.weeklyScores.map((w) => {
                  const isTc = w.gameweek === plan.tripleCaptainWeek;
                  const isUnl = w.gameweek === plan.unlimitedBudgetWeek;
                  return (
                    <th key={w.gameweek} className="pb-1 text-center">
                      <div className="num text-[11px] font-bold text-[#F4F4F6]">
                        H{w.gameweek}
                      </div>
                      <div className="mt-0.5 flex justify-center gap-0.5 min-h-[14px]">
                        {isTc && (
                          <span className="rounded bg-[#FF5500] px-1 text-[8px] font-extrabold text-[#0A0A0C]">
                            x3
                          </span>
                        )}
                        {isUnl && (
                          <span className="rounded bg-[#00E676] px-1 text-[8px] font-extrabold text-[#0A0A0C]">
                            ∞
                          </span>
                        )}
                        {w.isResetWeek && (
                          <span className="rounded border border-[#FF9F1C]/50 px-1 text-[8px] font-bold text-[#FF9F1C]">
                            RST
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {plan.matrixRows.map((row) => (
                <tr key={row.teamShort}>
                  <td className="py-1 pr-1">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-bold text-[#F4F4F6]">
                        {row.teamShort}
                      </span>
                      {row.isBig4 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#00E676]" title="Büyük 4" />
                      )}
                    </div>
                  </td>
                  {row.fixtures.map((cell) => (
                    <td key={cell.gameweek} className="text-center">
                      <div
                        className={`rounded-lg border px-1.5 py-1.5 ${FDR_CELL_CLASS[cell.fdr]}`}
                      >
                        <div className="text-[10px] font-bold leading-none">
                          {cell.opponentShort}
                        </div>
                        <div className="mt-0.5 flex items-center justify-center gap-1 text-[9px] opacity-90">
                          <span>{cell.isHome ? 'E' : 'D'}</span>
                          <span className="num font-bold">({cell.fdr})</span>
                        </div>
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}

        {/* Weekly Big-4 Convergence Breakdown */}
        <div className="mt-3 space-y-1.5 border-t border-[#24242C] pt-3">
          {plan.weeklyScores.map((w) => (
            <div
              key={w.gameweek}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="num text-[11px] font-bold text-[#F4F4F6]">
                    {w.gameweek}. Hafta
                  </span>
                  {w.gameweek === plan.tripleCaptainWeek && (
                    <span className="rounded bg-[#FF5500]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#FF5500]">
                      x3 Kaptan Önerisi
                    </span>
                  )}
                  {w.gameweek === plan.unlimitedBudgetWeek && (
                    <span className="rounded bg-[#00E676]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#00E676]">
                      Limitsiz Bütçe Önerisi
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[10px] text-[#9A9AA6]">{w.summary}</p>
              </div>
              <div className="shrink-0 text-right">
                <div className="num text-[10px] text-[#9A9AA6]">
                  Uyum: <strong className="text-[#00E676]">{w.big4ConvergenceScore}</strong>
                </div>
                <div className="num text-[10px] text-[#9A9AA6]">
                  Zirve: <strong className="text-[#FF5500]">{w.singleCaptainPeakScore}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
