import { SYSTEM_PROMPT, API_OUTPUT_SCHEMA } from '../prompts/bundled.js';
import { REQUEST_TIMEOUT_MS } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import {
  ProviderError,
  fetchWithTimeout,
  mapHttpError,
  safeParseResponseJson,
} from './errors.js';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export function buildGeminiRequestBody({
  imageBase64,
  mime,
  userMessage,
  systemPrompt = SYSTEM_PROMPT,
  schema = API_OUTPUT_SCHEMA,
  repairHistory = [],
  includeMediaResolution = true,
  includeJsonSchema = true,
}) {
  const contents = [
    {
      role: 'user',
      parts: [
        { text: userMessage },
        {
          inline_data: {
            mime_type: mime,
            data: imageBase64,
          },
        },
      ],
    },
  ];

  for (const turn of repairHistory) {
    contents.push({
      role: 'model',
      parts: [{ text: turn.assistantText }],
    });
    contents.push({
      role: 'user',
      parts: [{ text: turn.repairPrompt }],
    });
  }

  const generationConfig = {
    responseMimeType: 'application/json',
  };
  if (includeJsonSchema && schema) {
    generationConfig.responseJsonSchema = schema;
  }
  if (includeMediaResolution) {
    generationConfig.mediaResolution = 'MEDIA_RESOLUTION_HIGH';
  }

  return {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents,
    generationConfig,
  };
}

export function extractGeminiResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new ProviderError(t('errGeminiParse'), { code: 'PARSE_ERROR' });
  }

  const blockReason = data.promptFeedback?.blockReason;
  if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
    throw new ProviderError(t('errGeminiBlocked', { reason: blockReason }), {
      code: 'SAFETY_BLOCKED',
      rawDetail: blockReason,
      retryable: false,
    });
  }

  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate) {
    throw new ProviderError(t('errGeminiNoCandidate'), { code: 'EMPTY_RESPONSE' });
  }

  const finishReason = candidate.finishReason;
  if (
    finishReason === 'SAFETY' ||
    finishReason === 'RECITATION' ||
    finishReason === 'PROHIBITED_CONTENT' ||
    finishReason === 'BLOCKLIST' ||
    finishReason === 'SPII'
  ) {
    throw new ProviderError(t('errGeminiFinishSafety', { reason: finishReason }), {
      code: 'SAFETY_BLOCKED',
      rawDetail: finishReason,
      retryable: false,
    });
  }

  const parts = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
  // Skip thinking parts (`part.thought === true`) on Gemini 3/4 thinking models.
  const textParts = parts
    .filter(p => p && typeof p.text === 'string' && !p.thought)
    .map(p => p.text);

  const rawText = textParts.join('').trim();
  if (!rawText) {
    throw new ProviderError(t('errGeminiEmpty'), { code: 'EMPTY_RESPONSE' });
  }

  const meta = data.usageMetadata || {};
  const usage = {
    inputTokens: Number(meta.promptTokenCount || 0),
    outputTokens: Number(meta.candidatesTokenCount || 0),
    totalTokens: Number(
      meta.totalTokenCount ||
        (Number(meta.promptTokenCount || 0) + Number(meta.candidatesTokenCount || 0))
    ),
  };

  return { rawText, usage };
}

export async function callGemini({
  apiKey,
  model,
  imageBase64,
  mime,
  userMessage,
  systemPrompt = SYSTEM_PROMPT,
  schema = API_OUTPUT_SCHEMA,
  repairHistory = [],
  signal,
  timeoutMs = REQUEST_TIMEOUT_MS,
}) {
  const cleanModel = encodeURIComponent(String(model || '').replace(/^models\//, '').trim());
  const endpoint = `${GEMINI_BASE}/${cleanModel}:generateContent`;

  const attempts = [
    { includeMediaResolution: true, includeJsonSchema: true },
    { includeMediaResolution: false, includeJsonSchema: true },
    { includeMediaResolution: false, includeJsonSchema: false },
  ];

  let lastError = null;
  for (let i = 0; i < attempts.length; i++) {
    const body = buildGeminiRequestBody({
      imageBase64,
      mime,
      userMessage,
      systemPrompt,
      schema,
      repairHistory,
      ...attempts[i],
    });

    const resp = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
      signal
    );

    const { data, text } = await safeParseResponseJson(resp);
    if (resp.ok) {
      return extractGeminiResponse(data);
    }

    lastError = mapHttpError(resp.status, data, text, 'Gemini');
    // Only fall back on 400 errors that look like unsupported config fields
    if (resp.status === 400 && i < attempts.length - 1) {
      const detail = lastError.rawDetail.toLowerCase();
      if (
        detail.includes('media') ||
        detail.includes('schema') ||
        detail.includes('unknown name') ||
        detail.includes('not supported') ||
        detail.includes('additionalproperties')
      ) {
        continue;
      }
    }
    throw lastError;
  }

  throw lastError;
}
