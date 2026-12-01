'use client';

import { useState } from 'react';
import { Eye, EyeOff, KeyRound, RotateCcw, X } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  apiKey: string;
  onSaveApiKey: (key: string) => void;
  onResetAllData: () => void;
  onClose: () => void;
}

export default function SettingsModal({
  isOpen,
  apiKey,
  onSaveApiKey,
  onResetAllData,
  onClose,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [showKey, setShowKey] = useState(false);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveApiKey(draftKey.trim());
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama Ayarları"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-[460px] rounded-2xl border border-[#24242C] bg-[#141418] p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#24242C] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#00E676]" />
            <h2 className="text-sm font-bold text-[#F4F4F6]">Gemini API & Kalıcılık Ayarları</h2>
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

        <form onSubmit={handleSave} className="mt-3.5 space-y-3">
          <div>
            <label
              htmlFor="gemini-api-key"
              className="block text-[11px] font-semibold text-[#D0D0DA]"
            >
              Gemini API Anahtarı (localStorage’da saklanır)
            </label>
            <p className="mt-0.5 text-[10px] text-[#9A9AA6]">
              Puan tablosu görsel analizi (Vision) ve haftalık Süper Lig analizi için kullanılır (otomatik hızlı yedekleme: gemini-3.5-flash-lite → gemini-3.1-flash-lite → gemini-flash-lite-latest → gemini-3.8-flash).
            </p>
            <div className="relative mt-2">
              <input
                id="gemini-api-key"
                type={showKey ? 'text' : 'password'}
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIza..."
                className="w-full rounded-xl border border-[#24242C] bg-[#0A0A0C] py-2.5 pr-10 pl-3 num text-xs text-[#F4F4F6] placeholder-[#646472] focus:border-[#00E676] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label="Anahtarı göster veya gizle"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#9A9AA6] hover:text-[#F4F4F6]"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-[#00E676] py-2.5 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => {
                onResetAllData();
                setDraftKey('');
                onClose();
              }}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#24242C] bg-[#0A0A0C] px-3 py-2.5 text-[11px] font-semibold text-[#FF8A50] hover:border-[#FF5500]/50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Verileri Sıfırla</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
