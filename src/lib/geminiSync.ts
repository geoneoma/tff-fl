export const PRIMARY_WEEKLY_MODEL = 'gemini-3.5-flash-lite';
export const SECONDARY_WEEKLY_MODEL = 'gemini-3.1-flash-lite';
export const FALLBACK_WEEKLY_MODEL = 'gemini-3.6-flash';

export interface WeeklySyncAttempt {
  model: string;
  useGrounding: boolean;
}

export interface WeeklySyncRunResult<T> {
  interaction: T;
  model: string;
  usedGrounding: boolean;
  fallbackNote?: string;
}

const HTTP_STATUS_REGEX = /\b(400|401|403|404|429|500|502|503|504)\b/;
const QUOTA_429_REGEX = /429|resource_exhausted|quota|limit:\s*0|rate.?limit|too many requests/i;
const GROUNDING_ERROR_REGEX = /google_search|grounding|search grounding|tool.*not.*support|free.?tier/i;
const AUTH_ERROR_REGEX = /api_key_invalid|api key not valid|invalid api key|unauthenticated/i;
const MODEL_FALLBACKABLE_REGEX = /overloaded|unavailable|not found|internal error/i;

export function getErrorStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'code']) {
      const val = obj[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        return val;
      }
      if (typeof val === 'string') {
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 599) {
          return parsed;
        }
      }
    }
  }

  const text = getErrorText(error);
  const match = text.match(HTTP_STATUS_REGEX);
  return match ? Number(match[1]) : undefined;
}

export function getErrorText(error: unknown): string {
  if (typeof error === 'string') {
    return error.toLowerCase();
  }
  if (!error || typeof error !== 'object') {
    return String(error ?? '').toLowerCase();
  }

  const obj = error as Record<string, unknown>;
  const parts: string[] = [];

  if (typeof obj.message === 'string') parts.push(obj.message);
  if (typeof obj.body === 'string') parts.push(obj.body);
  if (obj.error && typeof obj.error === 'object') {
    const nested = obj.error as Record<string, unknown>;
    if (typeof nested.message === 'string') parts.push(nested.message);
    if (typeof nested.status === 'string') parts.push(nested.status);
  }
  if (error instanceof Error && error.message && !parts.includes(error.message)) {
    parts.push(error.message);
  }

  return parts.join(' ').toLowerCase();
}

export function isQuota429Error(error: unknown): boolean {
  if (getErrorStatus(error) === 429) return true;
  return QUOTA_429_REGEX.test(getErrorText(error));
}

export function isGroundingError(error: unknown): boolean {
  if (isQuota429Error(error)) return true;
  return GROUNDING_ERROR_REGEX.test(getErrorText(error));
}

export function isAuthError(error: unknown): boolean {
  if (isGroundingError(error)) return false;
  const status = getErrorStatus(error);
  if (status === 401 || status === 403) return true;
  return AUTH_ERROR_REGEX.test(getErrorText(error));
}

export function isModelFallbackableError(error: unknown): boolean {
  if (isAuthError(error)) return false;
  if (isQuota429Error(error)) return true;
  const status = getErrorStatus(error);
  if (status === 404 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return MODEL_FALLBACKABLE_REGEX.test(getErrorText(error));
}

export function buildWeeklySyncAttempts(useSearchGrounding: boolean): WeeklySyncAttempt[] {
  if (!useSearchGrounding) {
    return [
      { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
      { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
      { model: FALLBACK_WEEKLY_MODEL, useGrounding: false },
    ];
  }

  return [
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: true },
    { model: PRIMARY_WEEKLY_MODEL, useGrounding: false },
    { model: SECONDARY_WEEKLY_MODEL, useGrounding: false },
    { model: FALLBACK_WEEKLY_MODEL, useGrounding: false },
  ];
}

function buildFallbackNote(
  model: string,
  droppedGrounding: boolean,
  switchedModel: boolean
): string | undefined {
  if (droppedGrounding && switchedModel) {
    return `Google Search kotası (429) ve birincil model limiti nedeniyle ${model} (standart mod) ile güncellendi.`;
  }
  if (droppedGrounding) {
    return 'Google Search kotası (429 / ücretsiz katman) nedeniyle grounding aracı olmadan standart modelle güncellendi.';
  }
  if (switchedModel) {
    return `gemini-3.5-flash-lite kotası/yoğunluğu nedeniyle yedek model (${model}) ile güncellendi.`;
  }
  return undefined;
}

export async function runWeeklySyncWithFallback<T>(
  useSearchGrounding: boolean,
  execute: (attempt: WeeklySyncAttempt) => Promise<T>
): Promise<WeeklySyncRunResult<T>> {
  const attempts = buildWeeklySyncAttempts(useSearchGrounding);
  let droppedGrounding = false;
  let switchedModel = false;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const hasNext = i < attempts.length - 1;

    try {
      const interaction = await execute(attempt);
      return {
        interaction,
        model: attempt.model,
        usedGrounding: attempt.useGrounding,
        fallbackNote: buildFallbackNote(attempt.model, droppedGrounding, switchedModel),
      };
    } catch (err) {
      if (isAuthError(err) || !hasNext) {
        throw err;
      }

      if (attempt.useGrounding && (isGroundingError(err) || isModelFallbackableError(err))) {
        droppedGrounding = true;
        continue;
      }

      if (!attempt.useGrounding && isModelFallbackableError(err)) {
        switchedModel = true;
        continue;
      }

      throw err;
    }
  }

  throw new Error('Weekly sync attempt sequence exhausted.');
}
