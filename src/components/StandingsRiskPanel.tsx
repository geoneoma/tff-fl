'use client';

import { useRef, useState } from 'react';
import { Camera, Flame, Loader2, Shield, Sparkles, TrendingUp, Upload } from 'lucide-react';
import { RiskMode, StandingsAnalysis } from '@/types/fantasy';

interface StandingsRiskPanelProps {
  apiKey: string;
  riskMode: RiskMode;
  standingsAnalysis: StandingsAnalysis | null;
  onRiskModeChange: (mode: RiskMode) => void;
  onStandingsAnalyzed: (analysis: StandingsAnalysis) => void;
  onOpenSettings: () => void;
}

const RISK_OPTIONS: {
  id: RiskMode;
  title: string;
  gapLabel: string;
  desc: string;
  activeClass: string;
  icon: typeof Shield;
}[] = [
  {
    id: 'balanced',
    title: 'Dengeli',
    gapLabel: 'Fark < 30p',
    desc: 'Yüksek sahiplikli banko yıldızlar + 2-3 sürpriz değer.',
    activeClass: 'border-[#00E676] bg-[#00E676]/12 text-[#00E676]',
    icon: Shield,
  },
  {
    id: 'aggressive',
    title: 'Agresif Tırmanış',
    gapLabel: '30–80p',
    desc: 'Yüksek tavanlı differential’ler ve ofansif bek ağırlığı.',
    activeClass: 'border-[#FF9F1C] bg-[#FF9F1C]/12 text-[#FF9F1C]',
    icon: TrendingUp,
  },
  {
    id: 'all_in',
    title: 'All-In / Kumar',
    gapLabel: '> 80p / Son',
    desc: 'Düşük sahiplikli patlayıcı isimler + sürpriz kaptan.',
    activeClass: 'border-[#FF5500] bg-[#FF5500]/15 text-[#FF5500]',
    icon: Flame,
  },
];

export default function StandingsRiskPanel({
  apiKey,
  riskMode,
  standingsAnalysis,
  onRiskModeChange,
  onStandingsAnalyzed,
  onOpenSettings,
}: StandingsRiskPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setIsAnalyzing(true);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Görsel okunamadı.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/gemini/standings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
        },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: file.type || 'image/png',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Görsel analiz edilemedi.');
      }

      const analysis = data as StandingsAnalysis;
      onStandingsAnalyzed(analysis);
      onRiskModeChange(analysis.recommendedRiskMode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Görsel analizi başarısız.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const applyManualPreset = (mode: RiskMode) => {
    onRiskModeChange(mode);
    const presetGap = mode === 'balanced' ? 18 : mode === 'aggressive' ? 54 : 105;
    onStandingsAnalyzed({
      userRank: mode === 'balanced' ? 2 : mode === 'aggressive' ? 5 : 9,
      totalTeams: 10,
      userPoints: 650 - presetGap,
      leaderPoints: 650,
      gapToLeader: presetGap,
      nextRivalName: mode === 'balanced' ? 'Lider' : 'Üst Sıra Rakibi',
      gapToNextRival: mode === 'balanced' ? presetGap : 14,
      recommendedRiskMode: mode,
      tacticalNote:
        mode === 'balanced'
          ? 'Liderle fark düşük; şablon yıldızlarla puan tabanını koru.'
          : mode === 'aggressive'
            ? '30–80p bandında tırmanış için ofansif bekler ve sürpriz orta sahalar öne çıkar.'
            : '80p+ farkta şablonu kırıp düşük sahiplikli kaptanla yüksek tavan kovalanıyor.',
      analyzedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      source: 'manual',
    });
  };

  return (
    <section className="rounded-2xl border border-[#24242C] bg-[#141418] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#00E676]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
              Lig Tablosu & Dinamik Risk Modu
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-[#9A9AA6]">
            Özel lig ekran görüntüsü yükle veya risk eşiğini seç.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isAnalyzing}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#00E676]/40 bg-[#00E676]/10 px-3 py-2 text-[11px] font-semibold text-[#00E676] transition hover:bg-[#00E676]/20 active:scale-95 disabled:opacity-50"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Okunuyor...</span>
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" />
              <span>Tablo Yükle</span>
            </>
          )}
        </button>
      </div>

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

      {standingsAnalysis && (
        <div className="mt-2.5 rounded-xl border border-[#24242C] bg-[#0A0A0C] p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#141418] border border-[#24242C] px-1.5 py-0.5 num font-semibold text-[#F4F4F6]">
                {standingsAnalysis.userRank}/{standingsAnalysis.totalTeams}. Sıra
              </span>
              <span className="text-[#9A9AA6]">
                Lider Farkı:{' '}
                <strong className="num text-[#FF5500]">-{standingsAnalysis.gapToLeader}p</strong>
              </span>
              <span className="text-[#9A9AA6]">
                Üst Rakip:{' '}
                <strong className="num text-[#00E676]">-{standingsAnalysis.gapToNextRival}p</strong>
              </span>
            </div>
            <span className="text-[10px] text-[#646472]">
              {standingsAnalysis.source === 'vision' ? 'Gemini Vision' : 'Manuel'} •{' '}
              {standingsAnalysis.analyzedAt}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#9A9AA6]">
            {standingsAnalysis.tacticalNote}
          </p>
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {RISK_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isSelected = riskMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => applyManualPreset(opt.id)}
              className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                isSelected
                  ? opt.activeClass
                  : 'border-[#24242C] bg-[#0A0A0C] text-[#9A9AA6] hover:border-[#343440]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="num text-[9px] font-semibold opacity-80">{opt.gapLabel}</span>
              </div>
              <span className="mt-1.5 text-[11px] font-bold leading-tight text-[#F4F4F6]">
                {opt.title}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[9px] leading-snug opacity-80">
                {opt.desc}
              </span>
            </button>
          );
        })}
      </div>

      {!standingsAnalysis && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[#646472]">
          <Upload className="h-3 w-3" />
          <span>İpucu: Lig tablosu PNG/JPG ekran görüntüsü yüklersen fark otomatik hesaplanır.</span>
        </div>
      )}
    </section>
  );
}
