'use client';

import { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Crown,
  ExternalLink,
  FileJson,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import JsonImportModal from '@/components/JsonImportModal';
import { RiskMode, WeeklySyncData } from '@/types/fantasy';

interface NostradamusTabProps {
  apiKey: string;
  riskMode: RiskMode;
  weeklySync: WeeklySyncData;
  onSyncComplete: (data: WeeklySyncData) => void;
  onImportJson: (
    rawJson: string
  ) => { ok: true; updatedSections: string[] } | { ok: false; error: string };
  onOpenSettings: () => void;
}

const RESULT_BADGE: Record<'MS 1' | 'MS X' | 'MS 2', string> = {
  'MS 1': 'border-[#00E676]/45 bg-[#00E676]/12 text-[#00E676]',
  'MS X': 'border-[#FF9F1C]/45 bg-[#FF9F1C]/12 text-[#FF9F1C]',
  'MS 2': 'border-[#FF5500]/45 bg-[#FF5500]/12 text-[#FF784E]',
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
  apiKey,
  riskMode,
  weeklySync,
  onSyncComplete,
  onImportJson,
  onOpenSettings,
}: NostradamusTabProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLiveSync = async () => {
    setErrorMsg(null);
    setImportSuccessMsg(null);
    setIsSyncing(true);
    try {
      const res = await fetch('/api/gemini/weekly-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
        },
        body: JSON.stringify({
          riskMode,
          currentGameweek: weeklySync.gameweek,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Canlı güncelleme başarısız.');
      }
      onSyncComplete(data as WeeklySyncData);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bağlantı hatası.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Live Sync Control Bar */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#00E676]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
                Canlı Süper Lig & Nostradamus
              </h2>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[10px] text-[#9A9AA6]">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold ${
                  weeklySync.isLiveSynced
                    ? 'bg-[#00E676]/15 text-[#00E676]'
                    : 'bg-[#1B1B21] text-[#9A9AA6]'
                }`}
              >
                <Activity className="h-2.5 w-2.5" />
                {weeklySync.isLiveSynced
                  ? weeklySync.usedGrounding
                    ? 'Google Search Canlı'
                    : `AI Analiz • ${weeklySync.usedModel ?? 'gemini-3.5-flash-lite'}`
                  : 'Hazır Analiz Seti'}
              </span>
              <span className="num">{weeklySync.syncedAt}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleLiveSync}
              disabled={isSyncing}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#00E676] px-3 py-2 text-[11px] font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95 disabled:opacity-60"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Güncelleniyor...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Haftalık Analizi Güncelle</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setImportModalOpen(true);
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-3 py-2 text-[11px] font-bold text-[#F4F4F6] transition hover:border-[#FF5500]/60 hover:text-[#FF5500] active:scale-95"
            >
              <FileJson className="h-3.5 w-3.5 text-[#FF5500]" />
              <span>JSON İçe Aktar</span>
            </button>
          </div>
        </div>

        {importSuccessMsg && (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#00E676]/40 bg-[#00E676]/10 px-3 py-2 text-[11px] text-[#00E676]">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{importSuccessMsg}</span>
          </div>
        )}

        {weeklySync.fallbackNote && !errorMsg && (
          <div className="mt-2 rounded-xl border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-3 py-2 text-[10px] text-[#FF9F1C]">
            {weeklySync.fallbackNote}
          </div>
        )}

        {errorMsg && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#FF5500]/40 bg-[#FF5500]/10 px-3 py-2 text-[11px] text-[#FF8A50]">
            <span>{errorMsg}</span>
            {errorMsg.toLowerCase().includes('api') && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 rounded-lg bg-[#FF5500] px-2 py-1 text-[10px] font-bold text-[#0A0A0C]"
              >
                Ayarlar
              </button>
            )}
          </div>
        )}

        {weeklySync.sources.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#24242C] pt-2.5">
            {weeklySync.sources.map((src, i) => (
              <a
                key={i}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[#24242C] bg-[#0A0A0C] px-2 py-1 text-[10px] text-[#9A9AA6] hover:border-[#00E676]/40 hover:text-[#00E676]"
              >
                <span className="max-w-[140px] truncate">{src.title}</span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
              </a>
            ))}
          </div>
        )}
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
            {weeklySync.weekLabel}
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          {weeklySync.captainCandidates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-3 text-[11px] text-[#9A9AA6]">
              Henüz kaptan adayı yüklenmedi. Yukarıdan JSON İçe Aktar veya Haftalık Analizi Güncelle kullan.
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
            Sakat & Cezalı Radarı ({weeklySync.injuries.length})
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

      {/* Nostradamus 9 Matches Table */}
      <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
            Nostradamus Haftanın {weeklySync.matches.length} Maç Tahmini
          </h3>
          <span className="text-[10px] text-[#646472]">Skor & Puan Odaklı</span>
        </div>

        <div className="mt-3 space-y-2">
          {weeklySync.matches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#24242C] bg-[#0A0A0C] px-3 py-3 text-[11px] text-[#9A9AA6]">
              Maç tahmini bulunmuyor. JSON İçe Aktar ile haftalık fikstür ekleyebilirsin.
            </div>
          ) : (
            weeklySync.matches.map((match) => (
            <article
              key={match.id}
              className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] text-[#646472]">
                <span>{match.kickoff}</span>
                <span className="font-semibold text-[#00E676]">{match.keyPick}</span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1 text-xs font-bold text-[#F4F4F6] truncate">
                  {match.homeTeam}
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

                <div className="min-w-0 flex-1 text-right text-xs font-bold text-[#F4F4F6] truncate">
                  {match.awayTeam}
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

      <JsonImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onApplyJson={(raw) => {
          const result = onImportJson(raw);
          if (result.ok) {
            setImportSuccessMsg(
              `JSON kaydedildi: ${result.updatedSections.join(', ')} güncellendi.`
            );
          }
          return result;
        }}
      />
    </div>
  );
}
