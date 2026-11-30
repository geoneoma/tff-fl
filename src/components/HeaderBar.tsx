'use client';

import { Settings, ShieldCheck } from 'lucide-react';
import { RiskMode } from '@/types/fantasy';

interface HeaderBarProps {
  gameweek: number;
  riskMode: RiskMode;
  hasApiKey: boolean;
  onOpenSettings: () => void;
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
    label: 'All-In',
    classes: 'border-[#FF5500]/45 bg-[#FF5500]/15 text-[#FF5500]',
  },
};

export default function HeaderBar({
  gameweek,
  riskMode,
  hasApiKey,
  onOpenSettings,
}: HeaderBarProps) {
  const badge = RISK_BADGE[riskMode];

  return (
    <header className="sticky top-0 z-40 border-b border-[#24242C] bg-[#0A0A0C]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[480px] items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#24242C] bg-[#141418]">
            <ShieldCheck className="h-4 w-4 text-[#00E676]" />
          </div>
          <div>
            <h1 className="text-[13px] font-bold tracking-tight text-[#F4F4F6] leading-none">
              TFF FL Kadro Mühendisi
            </h1>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#9A9AA6]">
              <span className="num font-semibold text-[#00E676]">H{gameweek}</span>
              <span className="text-[#24242C]">•</span>
              <span>xP Veri Motoru</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${badge.classes}`}
          >
            {badge.label}
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Ayarlar ve API Anahtarı"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#24242C] bg-[#141418] text-[#9A9AA6] transition hover:border-[#3A3A46] hover:text-[#F4F4F6] active:scale-95"
          >
            <Settings className="h-4 w-4" />
            <span
              className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                hasApiKey ? 'bg-[#00E676]' : 'bg-[#FF5500]'
              }`}
            />
          </button>
        </div>
      </div>
    </header>
  );
}
