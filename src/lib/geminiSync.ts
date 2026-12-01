import { GroundingSource } from '@/types/fantasy';

export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
] as const;

export const GEMINI_MODEL: string = GEMINI_FALLBACK_MODELS[0];
export const DEFAULT_GEMINI_TIMEOUT_MS = 15_000;

let cachedWorkingModel: string | null = null;

export function getCachedWorkingModel(): string | null {
  return cachedWorkingModel;
}

export function resetCachedWorkingModel(): void {
  cachedWorkingModel = null;
}

export function getOrderedFallbackModels(
  models: readonly string[] = GEMINI_FALLBACK_MODELS
): string[] {
  if (cachedWorkingModel && models.includes(cachedWorkingModel)) {
    return [cachedWorkingModel, ...models.filter((m) => m !== cachedWorkingModel)];
  }
  return [...models];
}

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

export function buildGenerateContentUrl(apiKey: string, model: string = GEMINI_MODEL): string {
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
  const text = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  if (AUTH_ERROR_REGEX.test(text)) return true;

  const status = getRestErrorStatus(error);
  if (status === 401) return true;
  if (status === 403) {
    return !/quota|grounding|google_search|model|permission_denied.*model/i.test(text);
  }
  return false;
}

export function isQuota429Error(error: unknown): boolean {
  if (getRestErrorStatus(error) === 429) return true;
  const text = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return QUOTA_429_REGEX.test(text);
}

export async function postGenerateContent(
  apiKey: string,
  payload: GenerateContentRequest,
  fetchImpl: typeof fetch = fetch,
  model: string = GEMINI_MODEL,
  timeoutMs = DEFAULT_GEMINI_TIMEOUT_MS
): Promise<GenerateContentResponse> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }

  try {
    const res = await fetchImpl(buildGenerateContentUrl(apiKey, model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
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
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiRestError(408, `Request timed out after ${timeoutMs}ms`, 'TIMEOUT');
    }
    throw err;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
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

export interface GeminiFallbackOptions {
  fetchImpl?: typeof fetch;
  models?: readonly string[];
  timeoutMs?: number;
}

export interface WeeklySyncFallbackResult {
  response: GenerateContentResponse;
  model: string;
  usedGrounding: boolean;
  fallbackNote?: string;
}

export async function generateWithModelFallback(
  apiKey: string,
  payload: GenerateContentRequest,
  options: GeminiFallbackOptions = {}
): Promise<WeeklySyncFallbackResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const orderedModels = getOrderedFallbackModels(options.models);
  let lastError: unknown;

  for (let i = 0; i < orderedModels.length; i++) {
    const model = orderedModels[i];
    try {
      const response = await postGenerateContent(apiKey, payload, fetchImpl, model, timeoutMs);
      cachedWorkingModel = model;
      return {
        response,
        model,
        usedGrounding: false,
        ...(i > 0
          ? {
              fallbackNote: `Birincil model hatası/yoğunluğu nedeniyle yedek model (${model}) ile tamamlandı.`,
            }
          : {}),
      };
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Tüm Gemini fallback modelleri başarısız oldu.');
}

export async function generateWeeklySyncWithSearchFallback(
  apiKey: string,
  buildPayload: (useGoogleSearch: boolean) => GenerateContentRequest,
  fetchImpl: typeof fetch = fetch,
  options: Omit<GeminiFallbackOptions, 'fetchImpl'> = {}
): Promise<WeeklySyncFallbackResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const orderedModels = getOrderedFallbackModels(options.models);
  const firstModel = orderedModels[0];

  try {
    const response = await postGenerateContent(
      apiKey,
      buildPayload(true),
      fetchImpl,
      firstModel,
      timeoutMs
    );
    cachedWorkingModel = firstModel;
    return {
      response,
      model: firstModel,
      usedGrounding: true,
    };
  } catch (err) {
    if (isAuthError(err)) {
      throw err;
    }

    const status = getRestErrorStatus(err);
    const retrySameModelWithoutTools = status === 429 || status === 400;
    const candidateModels =
      retrySameModelWithoutTools || orderedModels.length <= 1
        ? orderedModels
        : orderedModels.slice(1);

    let lastError: unknown = err;

    for (const model of candidateModels) {
      try {
        const response = await postGenerateContent(
          apiKey,
          buildPayload(false),
          fetchImpl,
          model,
          timeoutMs
        );
        cachedWorkingModel = model;
        return {
          response,
          model,
          usedGrounding: false,
          fallbackNote:
            model === firstModel
              ? `Google Search aracı kota/uyumluluk (${status ?? 'hata'}) nedeniyle devre dışı bırakılıp standart ${model} çağrısı ile güncellendi.`
              : `Birincil model/Google Search hatası nedeniyle yedek model (${model}, standart mod) ile güncellendi.`,
        };
      } catch (fallbackErr) {
        if (isAuthError(fallbackErr)) {
          throw fallbackErr;
        }
        lastError = fallbackErr;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Tüm Gemini fallback modelleri başarısız oldu.');
  }
}
