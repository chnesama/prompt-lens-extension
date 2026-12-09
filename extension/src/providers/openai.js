import { SYSTEM_PROMPT, API_OUTPUT_SCHEMA } from '../prompts/bundled.js';
import { REQUEST_TIMEOUT_MS } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import {
  ProviderError,
  fetchWithTimeout,
  mapHttpError,
  safeParseResponseJson,
} from './errors.js';

const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';

export function buildOpenAIRequestBody({
  model,
  imageBase64,
  mime,
  userMessage,
  systemPrompt = SYSTEM_PROMPT,
  schema = API_OUTPUT_SCHEMA,
  repairHistory = [],
  schemaName = 'reverse_prompt_result',
}) {
  const input = [
    {
      role: 'user',
      content: [
        { type: 'input_text', text: userMessage },
        {
          type: 'input_image',
          image_url: `data:${mime};base64,${imageBase64}`,
          detail: 'high',
        },
      ],
    },
  ];

  for (const turn of repairHistory) {
    input.push({
      role: 'assistant',
      content: [{ type: 'output_text', text: turn.assistantText }],
    });
    input.push({
      role: 'user',
      content: [{ type: 'input_text', text: turn.repairPrompt }],
    });
  }

  const body = {
    model: String(model || '').trim(),
    instructions: systemPrompt,
    input,
  };

  if (schema) {
    body.text = {
      format: {
        type: 'json_schema',
        name: schemaName,
        strict: true,
        schema,
      },
    };
  }

  return body;
}

export function extractOpenAIResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new ProviderError(t('errOpenaiParse'), { code: 'PARSE_ERROR' });
  }

  if (data.status === 'failed') {
    const msg = data.error?.message || t('errOpenaiUnknown');
    throw new ProviderError(t('errOpenaiFailed', { msg }), {
      code: 'SERVER_ERROR',
      rawDetail: msg,
    });
  }

  // Check for refusals and collect output_text blocks
  const collectedTexts = [];
  if (Array.isArray(data.output)) {
    for (const item of data.output) {
      if (!item || !Array.isArray(item.content)) continue;
      for (const block of item.content) {
        if (!block) continue;
        if (block.type === 'refusal') {
          throw new ProviderError(
            t('errOpenaiRefusal', { reason: block.refusal || t('errOpenaiRestricted') }),
            { code: 'SAFETY_BLOCKED', rawDetail: block.refusal || '', retryable: false }
          );
        }
        if (block.type === 'output_text' && typeof block.text === 'string') {
          collectedTexts.push(block.text);
        }
      }
    }
  }

  const rawText = (
    typeof data.output_text === 'string' && data.output_text.trim()
      ? data.output_text
      : collectedTexts.join('')
  ).trim();

  if (!rawText) {
    if (data.incomplete_details?.reason) {
      throw new ProviderError(
        t('errOpenaiIncomplete', { reason: data.incomplete_details.reason }),
        { code: 'INCOMPLETE' }
      );
    }
    throw new ProviderError(t('errOpenaiEmpty'), { code: 'EMPTY_RESPONSE' });
  }

  const u = data.usage || {};
  const usage = {
    inputTokens: Number(u.input_tokens || 0),
    outputTokens: Number(u.output_tokens || 0),
    totalTokens: Number(u.total_tokens || (Number(u.input_tokens || 0) + Number(u.output_tokens || 0))),
  };

  return { rawText, usage };
}

export async function callOpenAI({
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
  const body = buildOpenAIRequestBody({
    model,
    imageBase64,
    mime,
    userMessage,
    systemPrompt,
    schema,
    repairHistory,
  });

  const resp = await fetchWithTimeout(
    OPENAI_RESPONSES_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    },
    timeoutMs,
    signal
  );

  const { data, text } = await safeParseResponseJson(resp);
  if (!resp.ok) {
    throw mapHttpError(resp.status, data, text, 'OpenAI');
  }
  return extractOpenAIResponse(data);
}
