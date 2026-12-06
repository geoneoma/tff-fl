'use client';

import { ScoredPlayer } from '@/types/fantasy';

interface PitchViewProps {
  starters: ScoredPlayer[];
  bench: ScoredPlayer[];
  captainId: string;
  viceCaptainId: string;
  selectedPlayerId: string | null;
  onSelectPlayer: (player: ScoredPlayer) => void;
}

function shortSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0];
}

function fdrBorderColor(fdr: number): string {
  if (fdr <= 2) return 'border-[#00E676]/50';
  if (fdr === 3) return 'border-[#FF9F1C]/50';
  return 'border-[#FF5500]/50';
}

export default function PitchView({
  starters,
  bench,
  captainId,
  viceCaptainId,
  selectedPlayerId,
  onSelectPlayer,
}: PitchViewProps) {
  const fwds = starters.filter((p) => p.position === 'FWD');
  const mids = starters.filter((p) => p.position === 'MID');
  const defs = starters.filter((p) => p.position === 'DEF');
  const gks = starters.filter((p) => p.position === 'GK');

  const rows = [
    { label: 'FWD', players: fwds },
    { label: 'MID', players: mids },
    { label: 'DEF', players: defs },
    { label: 'GK', players: gks },
  ];

  return (
    <div className="space-y-3">
      {/* Tactical Pitch */}
      <div className="pitch-surface relative overflow-hidden rounded-2xl border border-[#24242C] px-2.5 py-4">
        {/* Pitch Line Markings */}
        <div className="pointer-events-none absolute inset-3 rounded-xl border border-[#24242C]/80">
          <div className="absolute inset-x-0 top-1/2 border-t border-[#24242C]/70" />
          <div className="absolute top-1/2 left-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#24242C]/70" />
          <div className="absolute top-0 left-1/2 h-10 w-32 -translate-x-1/2 border-x border-b border-[#24242C]/70" />
          <div className="absolute bottom-0 left-1/2 h-10 w-32 -translate-x-1/2 border-x border-t border-[#24242C]/70" />
        </div>

        <div className="relative z-10 flex flex-col gap-3.5">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-around gap-1">
              {row.players.map((player) => {
                const isCaptain = player.id === captainId;
                const isVice = player.id === viceCaptainId;
                const isSelected = player.id === selectedPlayerId;
                const displayXP = isCaptain ? player.xP * 2 : player.xP;

                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => onSelectPlayer(player)}
                    className={`group relative flex w-[68px] flex-col items-center rounded-xl border bg-[#141418]/95 px-1 py-1.5 transition active:scale-95 ${
                      isSelected
                        ? 'border-[#00E676] ring-1 ring-[#00E676]/60'
                        : `${fdrBorderColor(player.nextFixture.fdr)} hover:border-[#4A4A58]`
                    }`}
                  >
                    {(isCaptain || isVice) && (
                      <span
                        className={`absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-extrabold ${
                          isCaptain
                            ? 'bg-[#FF5500] text-[#0A0A0C]'
                            : 'bg-[#24242C] text-[#F4F4F6] border border-[#3E3E4C]'
                        }`}
                      >
                        {isCaptain ? 'C' : 'V'}
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <span className="rounded bg-[#0A0A0C] px-1 py-0.5 text-[8px] font-bold text-[#9A9AA6]">
                        {player.teamShort}
                      </span>
                      <span className="num text-[8px] font-medium text-[#646472]">
                        {player.price.toFixed(1)}M
                      </span>
                    </div>

                    <span className="mt-1 w-full truncate text-center text-[10px] font-bold text-[#F4F4F6]">
                      {shortSurname(player.name)}
                    </span>

                    <div className="mt-1 flex w-full items-center justify-between rounded-md bg-[#0A0A0C] px-1 py-0.5 text-[8px]">
                      <span className="text-[#9A9AA6]">
                        {player.nextFixture.opponentShort}
                        {player.nextFixture.isHome ? 'E' : 'D'}
                      </span>
                      <span className="num font-bold text-[#00E676]">{displayXP.toFixed(1)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Bench Row (only rendered when substitutes are available) */}
      {bench.length > 0 && (
        <div className="rounded-2xl border border-[#24242C] bg-[#141418] p-2.5">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A9AA6]">
              Yedek Kulübesi ({bench.length})
            </span>
            <span className="text-[10px] text-[#646472]">Detay için oyuncuya dokun</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {bench.map((player) => {
              const isSelected = player.id === selectedPlayerId;
              return (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => onSelectPlayer(player)}
                  className={`flex flex-col items-center rounded-xl border bg-[#0A0A0C] px-1.5 py-2 text-center transition active:scale-95 ${
                    isSelected ? 'border-[#00E676]' : 'border-[#24242C] hover:border-[#3A3A46]'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span className="text-[8px] font-bold text-[#00E676]">{player.position}</span>
                    <span className="text-[8px] text-[#646472]">{player.teamShort}</span>
                  </div>
                  <span className="mt-0.5 w-full truncate text-[10px] font-semibold text-[#F4F4F6]">
                    {shortSurname(player.name)}
                  </span>
                  <div className="mt-1 flex items-center gap-1 text-[9px]">
                    <span className="num text-[#9A9AA6]">{player.price.toFixed(1)}</span>
                    <span className="text-[#24242C]">/</span>
                    <span className="num font-bold text-[#00E676]">{player.xP.toFixed(1)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
