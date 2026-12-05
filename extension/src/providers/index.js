import { API_OUTPUT_SCHEMA, getPromptBundle } from '../prompts/bundled.js';
import { REQUEST_TIMEOUT_MS } from '../shared/constants.js';
import { buildRepairMessage } from '../shared/ratio.js';
import { extractJsonFromText, validateReversePromptResult } from '../shared/validate.js';
import { ProviderError } from './errors.js';
import { callGemini } from './gemini.js';
import { callOpenAI } from './openai.js';
import { callRelay } from './openai-compatible.js';

export { ProviderError } from './errors.js';
export { resolveChatCompletionsUrl } from './openai-compatible.js';

// 64x64 solid warm-amber PNG used for provider connection & capability tests
export const TEST_IMAGE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsItoMIMZywi+hcEKLNP1WgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELgvODEGHofwkYwAAAABJRU5ErkJggg==';

const TEST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'color'],
  properties: {
    ok: { type: 'boolean' },
    color: { type: 'string' },
  },
};

const TEST_SYSTEM_PROMPT =
  'You are a connectivity test responder. Reply ONLY with a JSON object matching {"ok": true, "color": "<dominant color name>"}.';
const TEST_USER_PROMPT =
  'Confirm you can see this 64x64 solid color square and return {"ok": true, "color": "<color>"} as JSON.';

async function invokeProvider(choice, params) {
  if (choice.providerType === 'gemini') {
    return callGemini({
      apiKey: choice.apiKey,
      model: choice.model,
      ...params,
    });
  }
  if (choice.providerType === 'openai') {
    return callOpenAI({
      apiKey: choice.apiKey,
      model: choice.model,
      ...params,
    });
  }
  if (choice.providerType === 'relay') {
    return callRelay({
      baseUrl: choice.baseUrl,
      apiKey: choice.apiKey,
      model: choice.model,
      providerLabel: choice.providerLabel || '中转站',
      capability: choice.capability || 'json_schema',
      ...params,
    });
  }
  throw new ProviderError(`不支持的服务商类型：${choice.providerType}`, {
    code: 'BAD_REQUEST',
    retryable: false,
  });
}

function mergeUsage(u1, u2) {
  if (!u2) return u1 || { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  const a = u1 || { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  return {
    inputTokens: a.inputTokens + (u2.inputTokens || 0),
    outputTokens: a.outputTokens + (u2.outputTokens || 0),
    totalTokens: a.totalTokens + (u2.totalTokens || 0),
  };
}

/**
 * Unified analysis runner with:
 * - JSON extraction & strict schema validation
 * - Automatic single repair pass when output fails parsing/validation
 * - Partial fallback if a usable `prompt` string exists even after repair fails
 */
export async function analyzeImage({
  choice,
  imageBase64,
  mime,
  userMessage,
  language = 'en',
  signal,
  onStage,
  timeoutMs = REQUEST_TIMEOUT_MS,
}) {
  const startedAt = Date.now();
  const { systemPrompt } = getPromptBundle(language);
  onStage?.('calling', `正在调用 ${choice.displayLabel} 分析画面…`);

  const first = await invokeProvider(choice, {
    imageBase64,
    mime,
    userMessage,
    systemPrompt,
    schema: API_OUTPUT_SCHEMA,
    signal,
    timeoutMs,
  });

  onStage?.('validating', '正在校验输出结构…');
  let rawText = first.rawText;
  let usage = first.usage;
  let usedCapability = first.usedCapability;
  let repaired = false;

  const evaluate = text => {
    const extracted = extractJsonFromText(text);
    if (!extracted.ok) {
      return { ok: false, data: null, errorSummary: extracted.error, errors: [extracted.error] };
    }
    const check = validateReversePromptResult(extracted.data);
    if (check.valid) {
      return { ok: true, data: extracted.data, errors: [] };
    }
    return {
      ok: false,
      data: extracted.data,
      errorSummary: check.errors.slice(0, 6).join('; '),
      errors: check.errors,
    };
  };

  let evalResult = evaluate(rawText);

  if (!evalResult.ok) {
    onStage?.('repairing', '输出结构有缺漏，正在自动修复一次…');
    const repairPrompt = buildRepairMessage(evalResult.errorSummary, language);
    try {
      const second = await invokeProvider(choice, {
        imageBase64,
        mime,
        userMessage,
        systemPrompt,
        schema: API_OUTPUT_SCHEMA,
        repairHistory: [{ assistantText: rawText, repairPrompt }],
        signal,
        timeoutMs,
      });
      rawText = second.rawText;
      usage = mergeUsage(usage, second.usage);
      if (second.usedCapability) usedCapability = second.usedCapability;
      const repairedEval = evaluate(rawText);
      if (repairedEval.ok || (repairedEval.data && !evalResult.data)) {
        evalResult = repairedEval;
      }
      repaired = evalResult.ok;
    } catch (repairErr) {
      // If user aborted, propagate abort immediately
      if (repairErr?.code === 'ABORTED') throw repairErr;
      // Otherwise fall through to partial check on first attempt
    }
  }

  const ms = Date.now() - startedAt;

  if (evalResult.ok) {
    return {
      json: evalResult.data,
      prompt: evalResult.data.prompt,
      language,
      partial: false,
      repaired,
      validationErrors: [],
      usage,
      model: choice.displayLabel,
      usedCapability,
      ms,
    };
  }

  // Fallback: if we have a non-empty `prompt` string, let the user use it with a warning
  if (evalResult.data && typeof evalResult.data.prompt === 'string' && evalResult.data.prompt.trim()) {
    return {
      json: evalResult.data,
      prompt: evalResult.data.prompt.trim(),
      language,
      partial: true,
      repaired: false,
      validationErrors: evalResult.errors,
      usage,
      model: choice.displayLabel,
      usedCapability,
      ms,
    };
  }

  throw new ProviderError(
    `模型输出不符合 JSON 格式要求（${evalResult.errorSummary}），请点击重试或切换模型。`,
    { code: 'SCHEMA_ERROR', rawDetail: evalResult.errorSummary, retryable: true }
  );
}

/**
 * Test provider credentials & vision support with a tiny 64x64 PNG.
 * For relays, probes json_schema -> json_object -> prompt_only and returns detectedCapability.
 */
export async function testProviderConnection({
  providerType,
  apiKey,
  baseUrl,
  model,
  providerLabel,
  signal,
}) {
  const startedAt = Date.now();
  const timeoutMs = 45_000;

  if (!apiKey || !String(apiKey).trim()) {
    throw new ProviderError('请先填写 API 密钥。', { code: 'AUTH_ERROR', retryable: false });
  }
  if (!model || !String(model).trim()) {
    throw new ProviderError('请至少填写一个模型 ID。', { code: 'BAD_REQUEST', retryable: false });
  }

  if (providerType === 'gemini') {
    const res = await callGemini({
      apiKey: apiKey.trim(),
      model: model.trim(),
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: TEST_USER_PROMPT,
      systemPrompt: TEST_SYSTEM_PROMPT,
      schema: TEST_SCHEMA,
      signal,
      timeoutMs,
    });
    const parsed = extractJsonFromText(res.rawText);
    return {
      ok: true,
      ms: Date.now() - startedAt,
      model: model.trim(),
      detail: parsed.ok ? `连接成功，返回 JSON 正常` : '连接成功（已收到模型响应）',
    };
  }

  if (providerType === 'openai') {
    const res = await callOpenAI({
      apiKey: apiKey.trim(),
      model: model.trim(),
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: TEST_USER_PROMPT,
      systemPrompt: TEST_SYSTEM_PROMPT,
      schema: TEST_SCHEMA,
      signal,
      timeoutMs,
    });
    const parsed = extractJsonFromText(res.rawText);
    return {
      ok: true,
      ms: Date.now() - startedAt,
      model: model.trim(),
      detail: parsed.ok ? `连接成功，严格 JSON Schema 正常` : '连接成功（已收到模型响应）',
    };
  }

  if (providerType === 'relay') {
    const modes = ['json_schema', 'json_object', 'prompt_only'];
    let lastErr = null;
    for (const mode of modes) {
      try {
        const res = await callRelay({
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim(),
          model: model.trim(),
          providerLabel: providerLabel || '中转站',
          capability: mode,
          imageBase64: TEST_IMAGE_PNG_BASE64,
          mime: 'image/png',
          userMessage: TEST_USER_PROMPT,
          systemPrompt: TEST_SYSTEM_PROMPT,
          schema: TEST_SCHEMA,
          signal,
          timeoutMs,
          allowAutoDowngrade: false,
        });
        const parsed = extractJsonFromText(res.rawText);
        const modeText =
          mode === 'json_schema'
            ? '严格 JSON Schema'
            : mode === 'json_object'
              ? 'JSON Object'
              : '仅提示词约束';
        return {
          ok: true,
          detectedCapability: mode,
          ms: Date.now() - startedAt,
          model: model.trim(),
          detail: parsed.ok
            ? `连接成功，已自动识别能力档位：${modeText}`
            : `连接成功（档位：${modeText}）`,
        };
      } catch (err) {
        lastErr = err;
        // Auth/404/network/abort errors shouldn't continue downgrading
        if (err?.status !== 400 && err?.status !== 422) {
          throw err;
        }
      }
    }
    throw lastErr || new ProviderError('中转站测试连接失败。', { code: 'HTTP_ERROR' });
  }

  throw new ProviderError(`不支持的服务商类型：${providerType}`, { code: 'BAD_REQUEST' });
}
