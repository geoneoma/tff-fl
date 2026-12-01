import { GroundingSource } from '@/types/fantasy';

export const GEMINI_MODEL = 'gemini-3.8-flash';

export type GenerateContentPart =
  | { text: string; thought?: boolean }
  | { inlineData: { mimeType: string; data: string } };

export interface GenerateContentRequest {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: Array<{ role?: string; parts: GenerateContentPart[] }>;
  tools?: Array<{ googleSearch: Record<string, never> }>;
  generationConfig?: {
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
    temperature?: number;
  };
}

export interface GenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
  error?: { code?: number; message?: string; status?: string };
}

export class GeminiRestError extends Error {
  readonly status: number;
  readonly rawBody: string;

  constructor(status: number, message: string, rawBody: string) {
    super(message);
    this.name = 'GeminiRestError';
    this.status = status;
    this.rawBody = rawBody;
  }
}

export function buildGenerateContentUrl(apiKey: string, model = GEMINI_MODEL): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
}

const QUOTA_429_REGEX = /429|resource_exhausted|quota|rate.?limit|too many requests/i;
const AUTH_ERROR_REGEX = /api_key_invalid|api key not valid|invalid api key|unauthenticated/i;

export function getRestErrorStatus(error: unknown): number | undefined {
  if (error instanceof GeminiRestError) {
    return error.status;
  }
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'code']) {
      const val = obj[key];
      if (typeof val === 'number' && Number.isFinite(val)) return val;
    }
  }
  return undefined;
}

export function isAuthError(error: unknown): boolean {
  const status = getRestErrorStatus(error);
  if (status === 401 || status === 403) return true;
  const text = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return AUTH_ERROR_REGEX.test(text);
}

export function isQuota429Error(error: unknown): boolean {
  if (getRestErrorStatus(error) === 429) return true;
  const text = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return QUOTA_429_REGEX.test(text);
}

export function shouldFallbackWithoutTools(error: unknown): boolean {
  if (isAuthError(error)) return false;
  const status = getRestErrorStatus(error);
  if (status === 429 || status === 400) return true;
  return isQuota429Error(error);
}

export async function postGenerateContent(
  apiKey: string,
  payload: GenerateContentRequest,
  fetchImpl: typeof fetch = fetch,
  model = GEMINI_MODEL
): Promise<GenerateContentResponse> {
  const res = await fetchImpl(buildGenerateContentUrl(apiKey, model), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const rawText = await res.text();
  let parsed: GenerateContentResponse | undefined;
  try {
    parsed = rawText ? (JSON.parse(rawText) as GenerateContentResponse) : undefined;
  } catch {
    parsed = undefined;
  }

  if (!res.ok) {
    const errMsg = parsed?.error?.message || rawText || `HTTP ${res.status}`;
    throw new GeminiRestError(res.status, errMsg, rawText);
  }

  return parsed ?? {};
}

export function extractTextFromGenerateContent(response: GenerateContentResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text as string)
    .join('\n')
    .trim();

  if (!text) {
    throw new Error('Gemini API boş yanıt döndürdü.');
  }
  return text;
}

export function extractGroundingSourcesFromGenerateContent(
  response: GenerateContentResponse
): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri !== 'string' || !uri || seen.has(uri)) continue;
    seen.add(uri);
    const title = chunk?.web?.title;
    sources.push({
      title: typeof title === 'string' && title ? title : uri,
      url: uri,
    });
  }

  return sources.slice(0, 6);
}

export interface WeeklySyncFallbackResult {
  response: GenerateContentResponse;
  model: string;
  usedGrounding: boolean;
  fallbackNote?: string;
}

export async function generateWeeklySyncWithSearchFallback(
  apiKey: string,
  buildPayload: (useGoogleSearch: boolean) => GenerateContentRequest,
  fetchImpl: typeof fetch = fetch
): Promise<WeeklySyncFallbackResult> {
  try {
    const response = await postGenerateContent(apiKey, buildPayload(true), fetchImpl);
    return {
      response,
      model: GEMINI_MODEL,
      usedGrounding: true,
    };
  } catch (err) {
    if (!shouldFallbackWithoutTools(err)) {
      throw err;
    }

    const response = await postGenerateContent(apiKey, buildPayload(false), fetchImpl);
    return {
      response,
      model: GEMINI_MODEL,
      usedGrounding: false,
      fallbackNote:
        'Google Search aracı kota/uyumluluk (429/400) nedeniyle devre dışı bırakılıp standart gemini-3.8-flash çağrısı ile güncellendi.',
    };
  }
}
