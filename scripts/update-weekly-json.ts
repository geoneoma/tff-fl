import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CLOUD_GEMINI_MODELS, generateCloudWeeklyJson } from '../src/lib/weeklyUpdater';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    console.error('HATA: GEMINI_API_KEY ortam değişkeni tanımlı değil.');
    process.exit(1);
  }

  const gameweekHint = process.env.GAMEWEEK_HINT?.trim() || undefined;
  const preferredModel = process.env.GEMINI_MODEL?.trim();
  const models = preferredModel
    ? [preferredModel, ...CLOUD_GEMINI_MODELS.filter((m) => m !== preferredModel)]
    : CLOUD_GEMINI_MODELS;

  console.log('Trendyol Süper Lig haftalık veri ve 3 taktik ilk 11 üretiliyor...');

  const { payload, model, usedGrounding } = await generateCloudWeeklyJson(apiKey, {
    models,
    gameweekHint,
  });

  if (!dryRun) {
    const outPath = resolve(process.cwd(), 'public/data/weekly-data.json');
    writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`Kaydedildi: ${outPath}`);
  } else {
    console.log('Dry-run modu aktif: dosya diske yazılmadı.');
  }

  console.log(
    [
      `Hafta: ${payload.gameweek}. Hafta (${payload.weekLabel})`,
      `Model: ${model} | Google Search Grounding: ${usedGrounding ? 'Evet' : 'Hayır'}`,
      `Maç Tahmini: ${payload.matches.length} | Oyuncu Havuzu: ${payload.players.length} | Sakat/Cezalı: ${payload.injuries.length}`,
      `Dengeli: ${payload.tactics.balanced.formation} (C: ${payload.tactics.balanced.captain})`,
      `Agresif: ${payload.tactics.aggressive.formation} (C: ${payload.tactics.aggressive.captain})`,
      `Sürpriz: ${payload.tactics.all_in.formation} (C: ${payload.tactics.all_in.captain})`,
    ].join('\n')
  );
}

main().catch((err) => {
  console.error('Haftalık güncelleme başarısız:', err instanceof Error ? err.message : err);
  process.exit(1);
});
