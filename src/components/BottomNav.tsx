'use client';

import { Compass, Radar, Shield } from 'lucide-react';

export type ActiveTab = 'squad' | 'radar' | 'nostradamus';

interface BottomNavProps {
  activeTab: ActiveTab;
  onChange: (tab: ActiveTab) => void;
}

const TABS: { id: ActiveTab; label: string; icon: typeof Shield }[] = [
  { id: 'squad', label: 'Haftanın Kadrosu', icon: Shield },
  { id: 'radar', label: 'Kart & Fikstür Radarı', icon: Radar },
  { id: 'nostradamus', label: 'Nostradamus', icon: Compass },
];

export default function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="Alt navigasyon"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#24242C] bg-[#0A0A0C]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-[480px] grid-cols-3 gap-1 px-2 py-1.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-semibold tracking-tight transition active:scale-[0.98] ${
                isActive
                  ? 'bg-[#141418] text-[#00E676] border border-[#00E676]/30'
                  : 'text-[#9A9AA6] hover:text-[#F4F4F6] border border-transparent'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${isActive ? 'text-[#00E676]' : 'text-[#9A9AA6]'}`}
              />
              <span className="truncate max-w-full leading-none">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
