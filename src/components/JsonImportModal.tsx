'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  FileJson,
  FolderSync,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  GEMINI_DEEP_RESEARCH_PROMPT,
  SAMPLE_DEEP_RESEARCH_JSON,
} from '@/lib/deepResearchPrompt';
import { previewImportedJson } from '@/lib/jsonImporter';

interface JsonImportModalProps {
  isOpen: boolean;
  initialTab?: 'import' | 'prompt';
  currentRawJson?: string | null;
  onClose: () => void;
  onApplyJson: (
    rawJson: string
  ) => { ok: true; updatedSections: string[] } | { ok: false; error: string };
  onSyncFromProjectFile?: () => Promise<
    { ok: true; message: string } | { ok: false; error: string }
  >;
  onResetAllData?: () => void;
}

export default function JsonImportModal({
  isOpen,
  initialTab = 'import',
  currentRawJson,
  onClose,
  onApplyJson,
  onSyncFromProjectFile,
  onResetAllData,
}: JsonImportModalProps) {
  const [activeTab, setActiveTab] = useState<'import' | 'prompt'>(initialTab);
  const [rawJson, setRawJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSyncingFile, setIsSyncingFile] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [isOpen, initialTab]);

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return previewImportedJson(rawJson);
  }, [rawJson]);

  if (!isOpen) return null;

  const loadFile = async (file: File) => {
    try {
      const text = await file.text();
      setRawJson(text);
      setErrorMsg(null);
      setInfoMsg(`"${file.name}" dosyası yüklendi.`);
    } catch {
      setErrorMsg('Dosya okunamadı.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await loadFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await loadFile(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!rawJson.trim()) {
      setErrorMsg('Lütfen önce JSON dosyasını yükle veya metni yapıştır.');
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

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(GEMINI_DEEP_RESEARCH_PROMPT);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      setErrorMsg('Panoya kopyalanamadı. Metni manuel seçip kopyalayabilirsin.');
    }
  };

  const handleDownloadJson = () => {
    const source = rawJson.trim() || currentRawJson?.trim();
    if (!source) return;
    const blob = new Blob([source], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tff-fl-haftalik-veri.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSyncProjectFile = async () => {
    if (!onSyncFromProjectFile) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSyncingFile(true);
    try {
      const res = await onSyncFromProjectFile();
      if (res.ok) {
        onClose();
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setIsSyncingFile(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Haftalık Analiz JSON Güncelle"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center"
    >
      <div className="flex max-h-[90dvh] w-full max-w-[460px] flex-col rounded-2xl border border-[#24242C] bg-[#141418] p-4 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#24242C] pb-3">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-[#00E676]" />
            <h2 className="text-sm font-bold text-[#F4F4F6]">Deep Research JSON Merkezi</h2>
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

        {/* Modal Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-[#24242C] bg-[#0A0A0C] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-bold transition ${
              activeTab === 'import'
                ? 'bg-[#141418] text-[#00E676] border border-[#00E676]/30'
                : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>JSON Yükle / Yapıştır</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prompt')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-bold transition ${
              activeTab === 'prompt'
                ? 'bg-[#141418] text-[#00E676] border border-[#00E676]/30'
                : 'text-[#9A9AA6] hover:text-[#F4F4F6]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Deep Research Promptu</span>
          </button>
        </div>

        {activeTab === 'import' ? (
          <form onSubmit={handleSubmit} className="mt-3 flex min-h-0 flex-1 flex-col space-y-2.5 overflow-y-auto no-scrollbar">
            {/* Drag & Drop / File Picker */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border border-dashed p-3 text-center transition ${
                isDragging
                  ? 'border-[#00E676] bg-[#00E676]/10'
                  : 'border-[#2E2E3A] bg-[#0A0A0C] hover:border-[#00E676]/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json,text/plain"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                <Upload className="h-4 w-4 text-[#00E676]" />
                <span>.json Dosyası Seç veya Buraya Sürükle</span>
              </div>
              <p className="mt-1 text-[10px] text-[#9A9AA6]">
                Gemini Deep Research çıktısını dosya olarak seç ya da aşağıya doğrudan yapıştır.
              </p>
            </div>

            {/* Action Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRawJson(SAMPLE_DEEP_RESEARCH_JSON);
                  setErrorMsg(null);
                  setInfoMsg('Örnek 15. hafta verisi dolduruldu.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#00E676] transition hover:border-[#00E676]/45"
              >
                <Sparkles className="h-3 w-3" />
                <span>Örnek Hafta Yükle</span>
              </button>

              {onSyncFromProjectFile && (
                <button
                  type="button"
                  onClick={handleSyncProjectFile}
                  disabled={isSyncingFile}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#F4F4F6] transition hover:border-[#00E676]/45 disabled:opacity-50"
                >
                  <FolderSync className="h-3 w-3 text-[#FF9F1C]" />
                  <span>{isSyncingFile ? 'Okunuyor...' : 'Proje Dosyasından Yenile'}</span>
                </button>
              )}

              {(rawJson.trim() || currentRawJson) && (
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#9A9AA6] transition hover:text-[#F4F4F6]"
                >
                  <Download className="h-3 w-3" />
                  <span>JSON İndir</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setRawJson('');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#24242C] bg-[#0A0A0C] px-2.5 py-1.5 text-[10px] font-semibold text-[#9A9AA6] transition hover:text-[#F4F4F6]"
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
                if (infoMsg) setInfoMsg(null);
              }}
              rows={8}
              spellCheck={false}
              placeholder='{"gameweek": 15, "matches": [...], "players": [...], "tactics": { "balanced": {...}, "aggressive": {...}, "all_in": {...} }}'
              className="w-full min-h-[160px] rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3 font-mono text-[11px] leading-relaxed text-[#F4F4F6] placeholder-[#646472] focus:border-[#00E676] focus:outline-none"
            />

            {/* Live Preview */}
            {preview && (
              preview.ok ? (
                <div className="rounded-xl border border-[#00E676]/35 bg-[#00E676]/10 px-3 py-2 text-[11px] text-[#00E676]">
                  <div className="font-bold">
                    Önizleme Hazır{preview.summary.gameweek ? ` · ${preview.summary.gameweek}. Hafta` : ''}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#B8F5D4]">
                    {preview.summary.tacticCount > 0
                      ? `${preview.summary.tacticCount} Hazır Taktik İlk 11`
                      : 'Taktikler oyuncu havuzundan üretilecek'}{' '}
                    • {preview.summary.playerCount} Oyuncu • {preview.summary.matchCount} Maç Tahmini •{' '}
                    {preview.summary.injuryCount} Sakat/Cezalı
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[#FF9F1C]/45 bg-[#FF9F1C]/10 px-3 py-2 text-[10px] text-[#FFBF66]">
                  {preview.error}
                </div>
              )
            )}

            {infoMsg && !errorMsg && (
              <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] px-3 py-2 text-[10px] text-[#9A9AA6]">
                {infoMsg}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-[#FF5500]/45 bg-[#FF5500]/12 px-3 py-2 text-[11px] text-[#FF8A50]">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#00E676] py-2.5 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Uygula &amp; Güncelle</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#24242C] bg-[#0A0A0C] px-4 py-2.5 text-xs font-semibold text-[#9A9AA6] hover:text-[#F4F4F6]"
              >
                İptal
              </button>
            </div>

            {onResetAllData && (
              <div className="flex justify-end border-t border-[#24242C] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetAllData();
                    setRawJson('');
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#FF8A50] hover:text-[#FF5500]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Tüm Kayıtlı Verileri Sıfırla</span>
                </button>
              </div>
            )}
          </form>
        ) : (
          <div className="mt-3 flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto no-scrollbar">
            <div className="rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3 text-[11px] leading-relaxed text-[#C6C6D0]">
              <div className="font-bold text-[#F4F4F6]">Nasıl Kullanılır?</div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[10px] text-[#9A9AA6]">
                <li>Aşağıdaki promptu tek tıkla kopyala.</li>
                <li>Gemini Deep Research&apos;e yapıştırıp haftanın JSON dosyasını ürettir.</li>
                <li>
                  Üretilen JSON&apos;u <strong className="text-[#F4F4F6]">JSON Yükle / Yapıştır</strong>{' '}
                  sekmesine bırak ya da proje içindeki{' '}
                  <code className="text-[#00E676]">public/data/weekly-data.json</code> dosyasını güncelle.
                </li>
              </ol>
            </div>

            <button
              type="button"
              onClick={handleCopyPrompt}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#00E676] py-2.5 text-xs font-extrabold text-[#0A0A0C] transition hover:brightness-110 active:scale-95"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Kopyalandı! Gemini Deep Research&apos;e Yapıştır</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Deep Research Promptunu Kopyala</span>
                </>
              )}
            </button>

            <textarea
              readOnly
              value={GEMINI_DEEP_RESEARCH_PROMPT}
              rows={11}
              className="w-full min-h-[210px] rounded-xl border border-[#24242C] bg-[#0A0A0C] p-3 font-mono text-[10px] leading-relaxed text-[#C6C6D0] focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
}
