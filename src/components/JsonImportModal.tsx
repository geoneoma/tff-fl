'use client';

import { useState } from 'react';
import { CheckCircle2, Eraser, FileJson, Sparkles, X } from 'lucide-react';
import { SAMPLE_IMPORT_JSON } from '@/lib/jsonImporter';

interface JsonImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyJson: (
    rawJson: string
  ) => { ok: true; updatedSections: string[] } | { ok: false; error: string };
}

export default function JsonImportModal({
  isOpen,
  onClose,
  onApplyJson,
}: JsonImportModalProps) {
  const [rawJson, setRawJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!rawJson.trim()) {
      setErrorMsg('Lütfen önce JSON metnini yapıştır.');
      return;
    }

    const result = onApplyJson(rawJson);
    if (!result.ok) {
      setErrorMsg(result.error);
      return;
    }

    setRawJson('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Haftalık Analiz JSON İçe Aktar"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-[460px] rounded-2xl border border-[#24242C] bg-[#141418] p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#24242C] pb-3">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-[#00E676]" />
            <h2 className="text-sm font-bold text-[#F4F4F6]">JSON Yapıştır / İçe Aktar</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#24242C] bg-[#0A0A0C] text-[#9A9AA6] hover:text-[#F4F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <p className="text-[11px] leading-relaxed text-[#9A9AA6]">
            API çağrısı yapmadan dışarıda hazırladığın haftalık analiz JSON&apos;ını yapıştır.
            Eksik bırakılan alanlarda mevcut veriler korunur ve değişiklikler kalıcı olarak
            kaydedilir.
          </p>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setRawJson(SAMPLE_IMPORT_JSON);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#00E676] transition hover:border-[#00E676]/45"
            >
              <Sparkles className="h-3 w-3" />
              <span>Örnek Şablonu Doldur</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRawJson('');
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#9A9AA6] transition hover:text-[#F4F4F6]"
            >
              <Eraser className="h-3 w-3" />
              <span>Temizle</span>
            </button>
          </div>

          <textarea
            value={rawJson}
            onChange={(e) => {
              setRawJson(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            rows={11}
            spellCheck={false}
            placeholder='{"gameweek": 15, "captainCandidates": [...], "injuries": [...], "matches": [...], "playerUpdates": [...], "squads": {...}, "fixtureRadarRows": [...]}'
            className="w-full min-h-[220px] rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3 font-mono text-[11px] leading-relaxed text-[#F4F4F6] placeholder-[#646472] focus:border-[#00E676] focus:outline-none"
          />

          {errorMsg && (
            <div className="rounded-xl border border-[#FF5500]/45 bg-[#FF5500]/12 px-3 py-2 text-[11px] text-[#FF8A50]">
              {errorMsg}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#00E676] py-2.5 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Uygula &amp; Kaydet</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#24242C] bg-[#0A0A0C] px-4 py-2.5 text-xs font-semibold text-[#9A9AA6] hover:text-[#F4F4F6]"
            >
              İptal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
