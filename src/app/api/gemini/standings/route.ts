import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  extractJsonFromText,
  standingsJsonSchema,
  standingsZodSchema,
} from '@/lib/geminiSchemas';
import {
  isAuthError,
  isQuota429Error,
  runWeeklySyncWithFallback,
} from '@/lib/geminiSync';
import { RiskMode, StandingsAnalysis } from '@/types/fantasy';

function deriveRiskMode(gapToLeader: number, userRank: number, totalTeams: number): RiskMode {
  if (gapToLeader > 80 || (totalTeams > 1 && userRank >= totalTeams)) {
    return 'all_in';
  }
  if (gapToLeader >= 30) {
    return 'aggressive';
  }
  return 'balanced';
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { imageBase64?: string; mimeType?: string };
    const apiKey =
      req.headers.get('x-gemini-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Gemini API anahtarı bulunamadı. Sağ üstteki Ayarlar menüsünden API anahtarını ekle.' },
        { status: 400 }
      );
    }

    if (!body.imageBase64) {
      return NextResponse.json(
        { error: 'Puan durumu ekran görüntüsü (base64) gönderilmedi.' },
        { status: 400 }
      );
    }

    const cleanBase64 = body.imageBase64.replace(/^data:image\/[^;]+;base64,/, '');
    const rawMime = (body.mimeType || 'image/png').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    const client = new GoogleGenAI({ apiKey });

    const result = await runWeeklySyncWithFallback(false, (attempt) =>
      client.interactions.create({
        model: attempt.model,
        store: false,
        system_instruction:
          'Sen TFF Fantezi Lig puan durumu görsel analiz uzmanısın. Yüklenen özel lig tablosu ekran görüntüsünden kullanıcının sırasını (vurgulanan veya "Sen/Ben/Kullanıcı" satırı, net değilse en olası satır), toplam takım sayısını, lider puanını, kullanıcının puanını, liderle puan farkını ve bir üst sıradaki rakiple farkını yüksek doğrulukla çıkar. Sadece JSON döndür.',
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: 'Bu TFF Fantezi Lig özel lig puan tablosu ekran görüntüsünü analiz et. Liderle olan puan farkını (gapToLeader) ve bir üst sıradaki rakibi (nextRivalName, gapToNextRival) tespit edip Türkçe kısa taktik notu (tacticalNote) üret.',
              },
              {
                type: 'image',
                data: cleanBase64,
                mime_type: mimeType,
              },
            ],
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: standingsJsonSchema,
        },
      })
    );

    const parsedRaw = extractJsonFromText(result.interaction.output_text);
    const parsed = standingsZodSchema.parse(parsedRaw);

    const gapToLeader = Math.max(
      0,
      parsed.gapToLeader || Math.max(0, parsed.leaderPoints - parsed.userPoints)
    );
    const recommendedRiskMode = deriveRiskMode(
      gapToLeader,
      parsed.userRank,
      parsed.totalTeams
    );

    const analysis: StandingsAnalysis = {
      userRank: parsed.userRank,
      totalTeams: parsed.totalTeams,
      userPoints: parsed.userPoints,
      leaderPoints: parsed.leaderPoints,
      gapToLeader,
      nextRivalName: parsed.nextRivalName,
      gapToNextRival: parsed.gapToNextRival,
      recommendedRiskMode,
      tacticalNote: parsed.tacticalNote,
      analyzedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      source: 'vision',
    };

    return NextResponse.json(analysis);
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
      error instanceof Error ? error.message : 'Görsel analiz sırasında beklenmeyen hata.';
    return NextResponse.json(
      { error: `Görsel analiz başarısız: ${message}` },
      { status: 502 }
    );
  }
}
