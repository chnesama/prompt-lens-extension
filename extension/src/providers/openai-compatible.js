import { SYSTEM_PROMPT, API_OUTPUT_SCHEMA } from '../prompts/bundled.js';
import { REQUEST_TIMEOUT_MS } from '../shared/constants.js';
import {
  ProviderError,
  fetchWithTimeout,
  mapHttpError,
  safeParseResponseJson,
} from './errors.js';

/**
 * Normalize user-supplied relay Base URL to a `/chat/completions` endpoint.
 * Handles:
 *  - https://relay.example.com          -> https://relay.example.com/v1/chat/completions
 *  - https://relay.example.com/v1       -> https://relay.example.com/v1/chat/completions
 *  - https://relay.example.com/api/v1/  -> https://relay.example.com/api/v1/chat/completions
 *  - https://relay.example.com/v1/chat/completions -> unchanged
 */
export function resolveChatCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new ProviderError('请先填写中转站的 Base URL。', {
      code: 'BAD_REQUEST',
      retryable: false,
    });
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ProviderError('中转站 Base URL 格式不正确，请以 https:// 开头。', {
      code: 'BAD_REQUEST',
      retryable: false,
    });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ProviderError('中转站地址必须使用 http:// 或 https:// 协议。', {
      code: 'BAD_REQUEST',
      retryable: false,
    });
  }
  if (/\/chat\/completions$/i.test(parsed.pathname)) {
    return trimmed;
  }
  if (/\/v\d+(?:beta)?(?:\/openai)?$/i.test(parsed.pathname)) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

export function buildRelayRequestBody({
  model,
  imageBase64,
  mime,
  userMessage,
  systemPrompt = SYSTEM_PROMPT,
  schema = API_OUTPUT_SCHEMA,
  capability = 'json_schema',
  repairHistory = [],
}) {
  const messages = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: [
        { type: 'text', text: userMessage },
        {
          type: 'image_url',
          image_url: {
            url: `data:${mime};base64,${imageBase64}`,
            detail: 'high',
          },
        },
      ],
    },
  ];

  for (const turn of repairHistory) {
    messages.push({ role: 'assistant', content: turn.assistantText });
    messages.push({ role: 'user', content: turn.repairPrompt });
  }

  const body = {
    model: String(model || '').trim(),
    messages,
  };

  if (capability === 'json_schema' && schema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'reverse_prompt_result',
        strict: true,
        schema,
      },
    };
  } else if (capability === 'json_object') {
    body.response_format = { type: 'json_object' };
  }

  return body;
}

export function extractRelayResponse(data, providerLabel = '中转站') {
  if (!data || typeof data !== 'object') {
    throw new ProviderError(`${providerLabel} 返回了无法解析的响应。`, { code: 'PARSE_ERROR' });
  }

  const choice = Array.isArray(data.choices) ? data.choices[0] : null;
  if (!choice || !choice.message) {
    throw new ProviderError(`${providerLabel} 未返回有效结果。`, { code: 'EMPTY_RESPONSE' });
  }

  if (choice.message.refusal) {
    throw new ProviderError(
      `模型拒绝分析该图片（${choice.message.refusal}）。`,
      { code: 'SAFETY_BLOCKED', rawDetail: choice.message.refusal, retryable: false }
    );
  }
  if (choice.finish_reason === 'content_filter') {
    throw new ProviderError(
      '内容触发模型安全过滤，无法生成反推结果。',
      { code: 'SAFETY_BLOCKED', rawDetail: 'content_filter', retryable: false }
    );
  }

  let rawText = '';
  const content = choice.message.content;
  if (typeof content === 'string') {
    rawText = content.trim();
  } else if (Array.isArray(content)) {
    rawText = content
      .filter(p => p && typeof p.text === 'string' && p.type !== 'thinking')
      .map(p => p.text)
      .join('')
      .trim();
  }

  if (!rawText) {
    throw new ProviderError(`${providerLabel} 返回了空内容，请重试。`, { code: 'EMPTY_RESPONSE' });
  }

  const u = data.usage || {};
  const usage = {
    inputTokens: Number(u.prompt_tokens || u.input_tokens || 0),
    outputTokens: Number(u.completion_tokens || u.output_tokens || 0),
    totalTokens: Number(
      u.total_tokens ||
        (Number(u.prompt_tokens || u.input_tokens || 0) +
          Number(u.completion_tokens || u.output_tokens || 0))
    ),
  };

  return { rawText, usage };
}

const CAPABILITY_ORDER = ['json_schema', 'json_object', 'prompt_only'];

export async function callRelay({
  baseUrl,
  apiKey,
  model,
  providerLabel = '中转站',
  capability = 'json_schema',
  imageBase64,
  mime,
  userMessage,
  systemPrompt = SYSTEM_PROMPT,
  schema = API_OUTPUT_SCHEMA,
  repairHistory = [],
  signal,
  timeoutMs = REQUEST_TIMEOUT_MS,
  allowAutoDowngrade = true,
}) {
  const endpoint = resolveChatCompletionsUrl(baseUrl);
  const startIdx = Math.max(0, CAPABILITY_ORDER.indexOf(capability));
  const modesToTry = allowAutoDowngrade
    ? CAPABILITY_ORDER.slice(startIdx)
    : [CAPABILITY_ORDER[startIdx]];

  let lastError = null;
  for (let i = 0; i < modesToTry.length; i++) {
    const mode = modesToTry[i];
    const body = buildRelayRequestBody({
      model,
      imageBase64,
      mime,
      userMessage,
      systemPrompt,
      schema,
      capability: mode,
      repairHistory,
    });

    const resp = await fetchWithTimeout(
      endpoint,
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
    if (resp.ok) {
      const parsed = extractRelayResponse(data, providerLabel);
      return { ...parsed, usedCapability: mode };
    }

    lastError = mapHttpError(resp.status, data, text, providerLabel);
    if ((resp.status === 400 || resp.status === 422) && i < modesToTry.length - 1) {
      // Downgrade capability when relay/model rejects response_format/json_schema
      continue;
    }
    throw lastError;
  }

  throw lastError;
}
