import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { isBlacklistedTeam } from '@/lib/blacklist';
import {
  extractJsonFromText,
  weeklySyncJsonSchema,
  weeklySyncZodSchema,
} from '@/lib/geminiSchemas';
import { GroundingSource, RiskMode, WeeklySyncData } from '@/types/fantasy';

function extractGroundingSources(interaction: unknown): GroundingSource[] {
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps;
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const block of step.content as Array<Record<string, unknown>>) {
      if (block?.type !== 'text' || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations as Array<Record<string, unknown>>) {
        if (ann?.type === 'url_citation' && typeof ann.url === 'string') {
          if (seen.has(ann.url)) continue;
          seen.add(ann.url);
          sources.push({
            title: typeof ann.title === 'string' && ann.title ? ann.title : ann.url,
            url: ann.url,
          });
        }
      }
    }
  }
  return sources.slice(0, 6);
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
    const client = new GoogleGenAI({ apiKey });

    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      tools: [{ type: 'google_search' }],
      system_instruction: `Sen TFF Fantezi Lig (Süper Lig) baş analistisin. Google Search ile en güncel Trendyol Süper Lig fikstürünü, sakat ve cezalı futbolcuları kontrol et.
KESİN KURALLAR:
1. Amedspor'da oynayan hiçbir futbolcuyu asla önerme, kaptan adayı veya kadro önerisi olarak yazma.
2. Menajer kartlarında asla ücretli (199 TL / satın alma) önerme; sıfır nakit kuralına uy.
3. TFF FL puanlamasını uygula: Defans golü 6 puan, Clean Sheet 4 puan, penaltı ve duran top kullananlar öncelikli.
4. Risk modu "${riskMode}" için uygun 3 kaptan adayı (Banko, Dengeli, Sürpriz) ve haftanın 9 maçı için Nostradamus skor/sonuç tahmini üret.`,
      input: `Trendyol Süper Lig güncel haftası (referans: ${currentGw}. hafta civarı) için Google Search ile:
1. Bu haftanın güncel 9 Süper Lig maç fikstürünü bul ve her maç için Nostradamus tahmini (predictedScore, MS 1/MS X/MS 2, güven %, keyPick, gerekçe) üret.
2. Güncel sakat, kart cezalısı ve şüpheli önemli Süper Lig oyuncularını listele.
3. "${riskMode}" risk moduna uygun 3 Kaptan adayı (Banko, Dengeli, Sürpriz) üret.
Yanıtı yalnızca şemaya uygun JSON olarak ver.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: weeklySyncJsonSchema,
      },
    });

    const parsedRaw = extractJsonFromText(interaction.output_text);
    const parsed = weeklySyncZodSchema.parse(parsedRaw);
    const sources = extractGroundingSources(interaction);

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
      sources,
      matches: safeMatches,
      captainCandidates: safeCaptains,
      injuries: safeInjuries,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Canlı Süper Lig verisi çekilemedi.';
    return NextResponse.json(
      { error: `Haftalık analiz güncellenemedi: ${message}` },
      { status: 502 }
    );
  }
}
