'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  CalendarDays,
  Crown,
  FileJson,
  Trophy,
} from 'lucide-react';
import { WeeklySyncData } from '@/types/fantasy';

interface NostradamusTabProps {
  weeklySync: WeeklySyncData;
  onOpenJsonModal: (tab?: 'import' | 'prompt') => void;
}

type MatchFilter = 'ALL' | 'MS 1' | 'MS X' | 'MS 2' | 'HIGH_CONF';

const RESULT_BADGE: Record<'MS 1' | 'MS X' | 'MS 2', string> = {
  'MS 1': 'border-[#00E676]/45 bg-[#00E676]/12 text-[#00E676]',
  'MS X': 'border-[#FF9F1C]/45 bg-[#FF9F1C]/12 text-[#FF9F1C]',
  'MS 2': 'border-[#FF5500]/45 bg-[#FF5500]/12 text-[#FF784E]',
};

const FDR_PILL: Record<number, string> = {
  1: 'border-[#00E676]/50 bg-[#00E676]/15 text-[#00E676]',
  2: 'border-[#00E676]/35 bg-[#00E676]/10 text-[#69F0AE]',
  3: 'border-[#FF9F1C]/40 bg-[#FF9F1C]/10 text-[#FF9F1C]',
  4: 'border-[#FF5500]/40 bg-[#FF5500]/10 text-[#FF784E]',
  5: 'border-[#FF5500]/60 bg-[#FF5500]/20 text-[#FF5500]',
};

const INJURY_STYLE: Record<'injured' | 'suspended' | 'doubtful', { label: string; cls: string }> = {
  injured: {
    label: 'SAKAT',
    cls: 'border-[#FF5500]/50 bg-[#FF5500]/15 text-[#FF5500]',
  },
  suspended: {
    label: 'CEZALI',
    cls: 'border-[#FF5500]/50 bg-[#FF5500]/15 text-[#FF8A50]',
  },
  doubtful: {
    label: 'ŞÜPHELİ',
    cls: 'border-[#FF9F1C]/50 bg-[#FF9F1C]/15 text-[#FF9F1C]',
  },
};

export default function NostradamusTab({
  weeklySync,
  onOpenJsonModal,
}: NostradamusTabProps) {
  const [filter, setFilter] = useState<MatchFilter>('ALL');

  const stats = useMemo(() => {
    const ms1 = weeklySync.matches.filter((m) => m.predictedResult === 'MS 1').length;
    const msX = weeklySync.matches.filter((m) => m.predictedResult === 'MS X').length;
    const ms2 = weeklySync.matches.filter((m) => m.predictedResult === 'MS 2').length;
    const banko = [...weeklySync.matches].sort((a, b) => b.confidence - a.confidence)[0] ?? null;
    return { ms1, msX, ms2, banko };
  }, [weeklySync.matches]);

  const filteredMatches = useMemo(() => {
    if (filter === 'ALL') return weeklySync.matches;
    if (filter === 'HIGH_CONF') return weeklySync.matches.filter((m) => m.confidence >= 75);
    return weeklySync.matches.filter((m) => m.predictedResult === filter);
  }, [weeklySync.matches, filter]);

  return (
    <div className="space-y-3.5">
      {/* Header Strip */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 shrink-0 text-[#00E676]" />
              <h2 className="truncate text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
                Haftalık Fikstür Tahminleri
              </h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#9A9AA6]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#00E676]/15 px-2 py-0.5 font-semibold text-[#00E676]">
                <Activity className="h-2.5 w-2.5" />
                {weeklySync.weekLabel}
              </span>
              <span className="num">{weeklySync.syncedAt}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenJsonModal('import')}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-3 py-2 text-[11px] font-bold text-[#F4F4F6] transition hover:border-[#00E676]/60 hover:text-[#00E676] active:scale-95"
          >
            <FileJson className="h-3.5 w-3.5 text-[#00E676]" />
            <span>JSON Güncelle</span>
          </button>
        </div>

        {/* Fixture Summary Strip */}
        {weeklySync.matches.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-[#24242C] pt-3">
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] py-1.5">
                <div className="text-[9px] text-[#9A9AA6]">Toplam</div>
                <div className="num text-xs font-extrabold text-[#F4F4F6]">
                  {weeklySync.matches.length} Maç
                </div>
              </div>
              <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] py-1.5">
                <div className="text-[9px] text-[#9A9AA6]">MS 1</div>
                <div className="num text-xs font-extrabold text-[#00E676]">{stats.ms1}</div>
              </div>
              <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] py-1.5">
                <div className="text-[9px] text-[#9A9AA6]">MS X</div>
                <div className="num text-xs font-extrabold text-[#FF9F1C]">{stats.msX}</div>
              </div>
              <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] py-1.5">
                <div className="text-[9px] text-[#9A9AA6]">MS 2</div>
                <div className="num text-xs font-extrabold text-[#FF784E]">{stats.ms2}</div>
              </div>
            </div>

            {stats.banko && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#00E676]/30 bg-[#00E676]/8 px-3 py-2 text-[11px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Trophy className="h-3.5 w-3.5 shrink-0 text-[#00E676]" />
                  <span className="truncate font-bold text-[#F4F4F6]">
                    Haftanın Bankosu: {stats.banko.homeTeam} – {stats.banko.awayTeam}
                  </span>
                </div>
                <span className="shrink-0 num font-extrabold text-[#00E676]">
                  {stats.banko.predictedResult} (%{stats.banko.confidence})
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Weekly Matches Predictions */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
            Maç Tahminleri ({filteredMatches.length})
          </h3>
          <span className="text-[10px] text-[#646472]">Skor · MS · FDR</span>
        </div>

        {/* Filter Pills */}
        {weeklySync.matches.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Tümü' },
                { id: 'MS 1', label: 'MS 1' },
                { id: 'MS X', label: 'MS X' },
                { id: 'MS 2', label: 'MS 2' },
                { id: 'HIGH_CONF', label: '%75+ Güven' },
              ] as { id: MatchFilter; label: string }[]
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                  filter === pill.id
                    ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                    : 'border-[#24242C] bg-[#0A0A0C] text-[#9A9AA6] hover:text-[#F4F4F6]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 space-y-2">
          {weeklySync.matches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-5 text-center text-[11px] text-[#9A9AA6]">
              Maç tahmini bulunmuyor. Üstteki <strong className="text-[#F4F4F6]">JSON Güncelle</strong>{' '}
              butonundan Gemini Deep Research JSON&apos;unu yükleyerek haftalık fikstürü görebilirsin.
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-4 text-center text-[11px] text-[#9A9AA6]">
              Seçili filtreye uyan maç bulunamadı.
            </div>
          ) : (
            filteredMatches.map((match) => (
              <article
                key={match.id}
                className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] text-[#646472]">
                  <span>{match.kickoff}</span>
                  <span className="font-semibold text-[#00E676]">{match.keyPick}</span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-[#F4F4F6]">
                      {match.homeTeam}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded border px-1 py-px text-[9px] font-semibold ${
                        FDR_PILL[match.fdrHome]
                      }`}
                    >
                      FDR {match.fdrHome}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="num rounded-lg border border-[#24242C] bg-[#141418] px-2.5 py-1 text-xs font-extrabold text-[#F4F4F6]">
                      {match.predictedScore}
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                        RESULT_BADGE[match.predictedResult]
                      }`}
                    >
                      {match.predictedResult}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 text-right">
                    <div className="truncate text-xs font-bold text-[#F4F4F6]">
                      {match.awayTeam}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded border px-1 py-px text-[9px] font-semibold ${
                        FDR_PILL[match.fdrAway]
                      }`}
                    >
                      FDR {match.fdrAway}
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#141418]">
                    <div
                      className="h-full rounded-full bg-[#00E676]"
                      style={{ width: `${match.confidence}%` }}
                    />
                  </div>
                  <span className="num text-[10px] font-semibold text-[#9A9AA6]">
                    %{match.confidence} Güven
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] leading-snug text-[#9A9AA6]">{match.reasoning}</p>
              </article>
            ))
          )}
        </div>
      </section>

      {/* 3 Captain Candidates */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Crown className="h-4 w-4 text-[#FF5500]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
              Haftanın 3 Kaptan Adayı
            </h3>
          </div>
          <span className="num text-[10px] font-semibold text-[#9A9AA6]">
            H{weeklySync.gameweek}
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          {weeklySync.captainCandidates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-3 text-[11px] text-[#9A9AA6]">
              Henüz kaptan adayı yüklenmedi.
            </div>
          ) : (
            weeklySync.captainCandidates.map((cand, idx) => (
              <div
                key={`${cand.playerName}-${idx}`}
                className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                          cand.tier === 'Banko'
                            ? 'bg-[#00E676]/15 text-[#00E676]'
                            : cand.tier === 'Dengeli'
                              ? 'bg-[#FF9F1C]/15 text-[#FF9F1C]'
                              : 'bg-[#FF5500]/15 text-[#FF5500]'
                        }`}
                      >
                        {cand.tier}
                      </span>
                      <span className="text-xs font-bold text-[#F4F4F6]">{cand.playerName}</span>
                    </div>
                    <div className="mt-1 text-[10px] text-[#9A9AA6]">
                      {cand.team} ({cand.position}) • vs {cand.opponent} • Sahiplik{' '}
                      <span className="num">%{cand.ownership}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-right">
                    <div className="rounded-lg border border-[#24242C] bg-[#141418] px-2 py-1">
                      <div className="text-[8px] text-[#9A9AA6]">x2</div>
                      <div className="num text-xs font-bold text-[#00E676]">
                        {cand.x2Points.toFixed(1)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#FF5500]/35 bg-[#FF5500]/10 px-2 py-1">
                      <div className="text-[8px] text-[#FF8A50]">x3</div>
                      <div className="num text-xs font-bold text-[#FF5500]">
                        {cand.x3Points.toFixed(1)}
                      </div>
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-[#C6C6D0]">{cand.rationale}</p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Injury & Suspension Radar */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center gap-1.5">
          <AlertOctagon className="h-4 w-4 text-[#FF5500]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
            Sakat &amp; Cezalı Radarı ({weeklySync.injuries.length})
          </h3>
        </div>
        <div className="mt-2.5 space-y-1.5">
          {weeklySync.injuries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-3 text-[11px] text-[#9A9AA6]">
              Kayıtlı sakat veya cezalı raporu bulunmuyor.
            </div>
          ) : (
            weeklySync.injuries.map((item, idx) => {
              const st = INJURY_STYLE[item.status] ?? INJURY_STYLE.doubtful;
              return (
                <div
                  key={`${item.playerName}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-bold text-[#F4F4F6]">
                      {item.playerName}{' '}
                      <span className="font-normal text-[#9A9AA6]">({item.team})</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#9A9AA6]">{item.note}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold ${st.cls}`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
