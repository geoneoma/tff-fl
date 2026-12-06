'use client';

import { FileJson, ShieldCheck, Sparkles } from 'lucide-react';
import { RiskMode } from '@/types/fantasy';

interface HeaderBarProps {
  gameweek: number;
  hasData: boolean;
  riskMode: RiskMode;
  onOpenJsonModal: (tab?: 'import' | 'prompt') => void;
}

const RISK_BADGE: Record<RiskMode, { label: string; classes: string }> = {
  balanced: {
    label: 'Dengeli',
    classes: 'border-[#00E676]/40 bg-[#00E676]/10 text-[#00E676]',
  },
  aggressive: {
    label: 'Agresif',
    classes: 'border-[#FF9F1C]/40 bg-[#FF9F1C]/10 text-[#FF9F1C]',
  },
  all_in: {
    label: 'Sürpriz',
    classes: 'border-[#FF5500]/45 bg-[#FF5500]/15 text-[#FF5500]',
  },
};

export default function HeaderBar({
  gameweek,
  hasData,
  riskMode,
  onOpenJsonModal,
}: HeaderBarProps) {
  const badge = RISK_BADGE[riskMode];

  return (
    <header className="sticky top-0 z-40 border-b border-[#24242C] bg-[#0A0A0C]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[480px] items-center justify-between gap-2 px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#24242C] bg-[#141418]">
            <ShieldCheck className="h-4 w-4 text-[#00E676]" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[13px] font-bold tracking-tight text-[#F4F4F6] leading-none">
              TFF FL Kadro Mühendisi
            </h1>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#9A9AA6]">
              <span className="num font-semibold text-[#00E676]">
                {hasData ? `H${gameweek}` : 'JSON Bekleniyor'}
              </span>
              <span className="text-[#24242C]">•</span>
              <span className={`rounded-full border px-1.5 py-px text-[9px] font-semibold ${badge.classes}`}>
                {badge.label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenJsonModal('prompt')}
            aria-label="Gemini Deep Research Promptu"
            title="Deep Research Promptu"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#24242C] bg-[#141418] text-[#9A9AA6] transition hover:border-[#00E676]/50 hover:text-[#00E676] active:scale-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenJsonModal('import')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00E676] px-2.5 py-1.5 text-[11px] font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
          >
            <FileJson className="h-3.5 w-3.5" />
            <span>JSON Güncelle</span>
          </button>
        </div>
      </div>
    </header>
  );
}
