import { NextRequest, NextResponse } from 'next/server';
import { isBlacklistedTeam } from '@/lib/blacklist';
import { extractJsonFromText, weeklySyncZodSchema } from '@/lib/geminiSchemas';
import {
  extractGroundingSourcesFromGenerateContent,
  extractTextFromGenerateContent,
  GenerateContentRequest,
  generateWeeklySyncWithSearchFallback,
  isAuthError,
  isQuota429Error,
} from '@/lib/geminiSync';
import { RiskMode, WeeklySyncData } from '@/types/fantasy';

function buildSystemInstruction(riskMode: RiskMode, useGoogleSearch: boolean): string {
  const intro = useGoogleSearch
    ? 'Sen TFF Fantezi Lig (Süper Lig) baş analistisin. Google Search ile en güncel Trendyol Süper Lig fikstürünü, sakat ve cezalı futbolcuları kontrol et.'
    : 'Sen TFF Fantezi Lig (Süper Lig) baş analistisin. Güncel Trendyol Süper Lig futbol bilgini kullanarak haftanın maç fikstürü, sakat/cezalı oyuncu değerlendirmesi ve kadro/kaptan analizi üret.';

  return `${intro}
KESİN KURALLAR:
1. Amedspor'da oynayan hiçbir futbolcuyu asla önerme, kaptan adayı veya kadro önerisi olarak yazma.
2. Menajer kartlarında asla ücretli (199 TL / satın alma) önerme; sıfır nakit kuralına uy.
3. TFF FL puanlamasını uygula: Defans golü 6 puan, Clean Sheet 4 puan, penaltı ve duran top kullananlar öncelikli.
4. Risk modu "${riskMode}" için uygun 3 kaptan adayı (Banko, Dengeli, Sürpriz) ve haftanın 9 maçı için Nostradamus skor/sonuç tahmini üret.
5. Yanıtı YALNIZCA geçerli JSON nesnesi olarak ver; markdown açıklaması veya ekstra metin ekleme.`;
}

function buildUserPrompt(currentGw: number, riskMode: RiskMode, useGoogleSearch: boolean): string {
  const sourceHint = useGoogleSearch
    ? `Trendyol Süper Lig güncel haftası (referans: ${currentGw}. hafta civarı) için Google Search ile:`
    : `Trendyol Süper Lig ${currentGw}. hafta (veya güncel hafta) için futbol bilginle:`;

  return `${sourceHint}
1. Bu haftanın 9 Süper Lig maç fikstürünü listele ve her maç için Nostradamus tahmini üret.
2. Güncel sakat, kart cezalısı ve şüpheli önemli Süper Lig oyuncularını listele.
3. "${riskMode}" risk moduna uygun tam olarak 3 Kaptan adayı (Banko, Dengeli, Sürpriz) üret.

Yanıt YALNIZCA aşağıdaki JSON şemasına birebir uymalıdır:
{
  "gameweek": number (1-38 tam sayı),
  "weekLabel": string (örn: "${currentGw}. Hafta Canlı Analiz"),
  "matches": [
    {
      "id": string (örn: "m1"),
      "homeTeam": string,
      "awayTeam": string,
      "kickoff": string (örn: "Cumartesi 19:00"),
      "predictedScore": string (örn: "2 - 1"),
      "predictedResult": "MS 1" | "MS X" | "MS 2",
      "confidence": number (40-95 tam sayı),
      "keyPick": string,
      "reasoning": string,
      "fdrHome": 1 | 2 | 3 | 4 | 5,
      "fdrAway": 1 | 2 | 3 | 4 | 5
    }
  ],
  "captainCandidates": [
    {
      "playerName": string,
      "team": string,
      "position": "GK" | "DEF" | "MID" | "FWD",
      "tier": "Banko" | "Dengeli" | "Sürpriz",
      "opponent": string,
      "xP": number,
      "x2Points": number,
      "x3Points": number,
      "ownership": number,
      "rationale": string
    }
  ],
  "injuries": [
    {
      "playerName": string,
      "team": string,
      "status": "injured" | "suspended" | "doubtful",
      "note": string
    }
  ]
}`;
}

function buildWeeklySyncPayload(
  currentGw: number,
  riskMode: RiskMode,
  useGoogleSearch: boolean
): GenerateContentRequest {
  const base: GenerateContentRequest = {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction(riskMode, useGoogleSearch) }],
    },
    contents: [
      {
        parts: [{ text: buildUserPrompt(currentGw, riskMode, useGoogleSearch) }],
      },
    ],
  };

  if (useGoogleSearch) {
    return {
      ...base,
      tools: [{ googleSearch: {} }],
    };
  }

  return {
    ...base,
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      riskMode?: RiskMode;
      currentGameweek?: number;
    };

    const apiKey =
      req.headers.get('x-gemini-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Gemini API anahtarı bulunamadı. Ayarlar menüsünden API anahtarını ekle.' },
        { status: 400 }
      );
    }

    const riskMode = body.riskMode ?? 'balanced';
    const currentGw = body.currentGameweek ?? 14;

    const result = await generateWeeklySyncWithSearchFallback(apiKey, (useGoogleSearch) =>
      buildWeeklySyncPayload(currentGw, riskMode, useGoogleSearch)
    );

    const outputText = extractTextFromGenerateContent(result.response);
    const parsedRaw = extractJsonFromText(outputText);
    const parsed = weeklySyncZodSchema.parse(parsedRaw);
    const sources = result.usedGrounding
      ? extractGroundingSourcesFromGenerateContent(result.response)
      : [];

    const safeCaptains = parsed.captainCandidates.filter((c) => !isBlacklistedTeam(c.team));
    const safeInjuries = parsed.injuries.filter((i) => !isBlacklistedTeam(i.team));
    const safeMatches = parsed.matches.filter(
      (m) => !isBlacklistedTeam(m.homeTeam) && !isBlacklistedTeam(m.awayTeam)
    );

    const payload: WeeklySyncData = {
      gameweek: parsed.gameweek,
      weekLabel: parsed.weekLabel,
      syncedAt: new Date().toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      isLiveSynced: true,
      usedModel: result.model,
      usedGrounding: result.usedGrounding,
      ...(result.fallbackNote ? { fallbackNote: result.fallbackNote } : {}),
      sources,
      matches: safeMatches,
      captainCandidates: safeCaptains,
      injuries: safeInjuries,
    };

    return NextResponse.json(payload);
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json(
        { error: 'Gemini API anahtarı geçersiz veya yetkisiz. Ayarlar menüsünden anahtarını kontrol et.' },
        { status: 401 }
      );
    }

    if (isQuota429Error(error)) {
      return NextResponse.json(
        { error: 'Gemini API kota sınırı (429) aşıldı. Bir dakika sonra tekrar dene.' },
        { status: 429 }
      );
    }

    const message =
      error instanceof Error ? error.message : 'Canlı Süper Lig verisi çekilemedi.';
    return NextResponse.json(
      { error: `Haftalık analiz güncellenemedi: ${message}` },
      { status: 502 }
    );
  }
}
