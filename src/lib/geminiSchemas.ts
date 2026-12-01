import { z } from 'zod';

export const standingsJsonSchema = {
  type: 'object',
  properties: {
    userRank: { type: 'integer', description: 'Kullanıcının ligdeki sırası (1 tabanlı).' },
    totalTeams: { type: 'integer', description: 'Ligdeki toplam takım sayısı.' },
    userPoints: { type: 'number', description: 'Kullanıcının toplam puanı.' },
    leaderPoints: { type: 'number', description: 'Lig liderinin toplam puanı.' },
    gapToLeader: { type: 'number', description: 'Liderle olan puan farkı (leaderPoints - userPoints).' },
    nextRivalName: { type: 'string', description: 'Bir üst sıradaki rakip takım/menajer adı.' },
    gapToNextRival: { type: 'number', description: 'Bir üst sıradaki rakiple puan farkı.' },
    tacticalNote: { type: 'string', description: 'Türkçe kısa taktik özet (1-2 cümle).' },
  },
  required: [
    'userRank',
    'totalTeams',
    'userPoints',
    'leaderPoints',
    'gapToLeader',
    'nextRivalName',
    'gapToNextRival',
    'tacticalNote',
  ],
} as const;

export const standingsZodSchema = z.object({
  userRank: z.number().int().min(1).default(1),
  totalTeams: z.number().int().min(1).default(10),
  userPoints: z.number().min(0).default(0),
  leaderPoints: z.number().min(0).default(0),
  gapToLeader: z.number().min(0).default(0),
  nextRivalName: z.string().default('Üst Sıra Rakibi'),
  gapToNextRival: z.number().min(0).default(0),
  tacticalNote: z.string().default('Puan tablosu analiz edildi.'),
});

export const weeklySyncJsonSchema = {
  type: 'object',
  properties: {
    gameweek: { type: 'integer', description: 'Güncel Trendyol Süper Lig hafta numarası.' },
    weekLabel: { type: 'string', description: 'Kısa hafta etiketi, örn: 14. Hafta Canlı Analiz.' },
    matches: {
      type: 'array',
      description: 'Haftanın 9 Süper Lig maçı için Nostradamus tahminleri.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          homeTeam: { type: 'string' },
          awayTeam: { type: 'string' },
          kickoff: { type: 'string' },
          predictedScore: { type: 'string', description: 'Örn: 2 - 1' },
          predictedResult: { type: 'string', enum: ['MS 1', 'MS X', 'MS 2'] },
          confidence: { type: 'integer', minimum: 40, maximum: 95 },
          keyPick: { type: 'string' },
          reasoning: { type: 'string' },
          fdrHome: { type: 'integer', minimum: 1, maximum: 5 },
          fdrAway: { type: 'integer', minimum: 1, maximum: 5 },
        },
        required: [
          'id',
          'homeTeam',
          'awayTeam',
          'kickoff',
          'predictedScore',
          'predictedResult',
          'confidence',
          'keyPick',
          'reasoning',
          'fdrHome',
          'fdrAway',
        ],
      },
    },
    captainCandidates: {
      type: 'array',
      description: 'Tam olarak 3 kaptan adayı (Banko, Dengeli, Sürpriz). Amedspor oyuncusu ASLA dahil edilmez.',
      items: {
        type: 'object',
        properties: {
          playerName: { type: 'string' },
          team: { type: 'string' },
          position: { type: 'string', enum: ['GK', 'DEF', 'MID', 'FWD'] },
          tier: { type: 'string', enum: ['Banko', 'Dengeli', 'Sürpriz'] },
          opponent: { type: 'string' },
          xP: { type: 'number' },
          x2Points: { type: 'number' },
          x3Points: { type: 'number' },
          ownership: { type: 'number' },
          rationale: { type: 'string' },
        },
        required: [
          'playerName',
          'team',
          'position',
          'tier',
          'opponent',
          'xP',
          'x2Points',
          'x3Points',
          'ownership',
          'rationale',
        ],
      },
    },
    injuries: {
      type: 'array',
      description: 'Haftanın önemli sakat, cezalı ve şüpheli Süper Lig oyuncuları.',
      items: {
        type: 'object',
        properties: {
          playerName: { type: 'string' },
          team: { type: 'string' },
          status: { type: 'string', enum: ['injured', 'suspended', 'doubtful'] },
          note: { type: 'string' },
        },
        required: ['playerName', 'team', 'status', 'note'],
      },
    },
  },
  required: ['gameweek', 'weekLabel', 'matches', 'captainCandidates', 'injuries'],
} as const;

export const weeklySyncZodSchema = z.object({
  gameweek: z.number().int().min(1).max(38),
  weekLabel: z.string(),
  matches: z.array(
    z.object({
      id: z.string(),
      homeTeam: z.string(),
      awayTeam: z.string(),
      kickoff: z.string(),
      predictedScore: z.string(),
      predictedResult: z.enum(['MS 1', 'MS X', 'MS 2']),
      confidence: z.number().min(30).max(99),
      keyPick: z.string(),
      reasoning: z.string(),
      fdrHome: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
      fdrAway: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    })
  ),
  captainCandidates: z.array(
    z.object({
      playerName: z.string(),
      team: z.string(),
      position: z.enum(['GK', 'DEF', 'MID', 'FWD']),
      tier: z.enum(['Banko', 'Dengeli', 'Sürpriz']),
      opponent: z.string(),
      xP: z.number(),
      x2Points: z.number(),
      x3Points: z.number(),
      ownership: z.number(),
      rationale: z.string(),
    })
  ),
  injuries: z.array(
    z.object({
      playerName: z.string(),
      team: z.string(),
      status: z.enum(['injured', 'suspended', 'doubtful']),
      note: z.string(),
    })
  ),
});

export function extractJsonFromText(raw: string | null | undefined): unknown {
  if (!raw) {
    throw new Error('Model boş yanıt döndürdü.');
  }
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model yanıtından geçerli JSON ayrıştırılamadı.');
  }
}
