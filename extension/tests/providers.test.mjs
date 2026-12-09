import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildGeminiRequestBody, extractGeminiResponse, callGemini } from '../src/providers/gemini.js';
import { buildOpenAIRequestBody, extractOpenAIResponse, callOpenAI } from '../src/providers/openai.js';
import {
  resolveChatCompletionsUrl,
  buildRelayRequestBody,
  callRelay,
} from '../src/providers/openai-compatible.js';
import { analyzeImage, testProviderConnection, TEST_IMAGE_PNG_BASE64 } from '../src/providers/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sampleJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '..', '..', '反推指令', '示例输出_花束.json'), 'utf8')
);
const sampleJsonZh = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '..', '..', '反推指令', '示例输出_花束_中文.json'), 'utf8')
);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('resolveChatCompletionsUrl normalizes all relay URL shapes', () => {
  assert.equal(
    resolveChatCompletionsUrl('https://api.relay.com'),
    'https://api.relay.com/v1/chat/completions'
  );
  assert.equal(
    resolveChatCompletionsUrl('https://api.relay.com/v1/'),
    'https://api.relay.com/v1/chat/completions'
  );
  assert.equal(
    resolveChatCompletionsUrl('https://api.relay.com/proxy/v1'),
    'https://api.relay.com/proxy/v1/chat/completions'
  );
  assert.equal(
    resolveChatCompletionsUrl('https://api.relay.com/v1/chat/completions'),
    'https://api.relay.com/v1/chat/completions'
  );
  assert.equal(
    resolveChatCompletionsUrl('https://generativelanguage.googleapis.com/v1beta/openai'),
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
  );
  assert.throws(() => resolveChatCompletionsUrl('not-a-url'));
});

test('Gemini request body and response extraction skip thinking parts and catch safety blocks', () => {
  const body = buildGeminiRequestBody({
    imageBase64: TEST_IMAGE_PNG_BASE64,
    mime: 'image/png',
    userMessage: 'Test user msg',
  });
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.mediaResolution, 'MEDIA_RESOLUTION_HIGH');
  assert.ok(body.generationConfig.responseJsonSchema);
  assert.equal(body.contents[0].parts[1].inline_data.mime_type, 'image/png');

  const extracted = extractGeminiResponse({
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            { text: 'Let me think carefully about this image...', thought: true },
            { text: JSON.stringify(sampleJson) },
          ],
        },
      },
    ],
    usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 600, totalTokenCount: 2100 },
  });
  assert.equal(JSON.parse(extracted.rawText).aspect_ratio, '2:3');
  assert.equal(extracted.usage.totalTokens, 2100);

  assert.throws(
    () => extractGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }),
    err => err.code === 'SAFETY_BLOCKED'
  );
});

test('Gemini falls back cleanly when model rejects mediaResolution with 400', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, opts) => {
    calls++;
    const payload = JSON.parse(opts.body);
    if (calls === 1) {
      assert.equal(payload.generationConfig.mediaResolution, 'MEDIA_RESOLUTION_HIGH');
      return jsonResponse({ error: { message: 'Unknown name "mediaResolution" in generationConfig' } }, 400);
    }
    assert.equal(payload.generationConfig.mediaResolution, undefined);
    return jsonResponse({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }],
    });
  };
  try {
    const res = await callGemini({
      apiKey: 'AIzaTest',
      model: 'gemini-legacy',
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: 'test',
    });
    assert.equal(calls, 2);
    assert.equal(res.rawText, '{"ok":true}');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('OpenAI Responses request body, extraction, and refusal detection', () => {
  const body = buildOpenAIRequestBody({
    model: 'gpt-5.4',
    imageBase64: TEST_IMAGE_PNG_BASE64,
    mime: 'image/png',
    userMessage: 'hello',
  });
  assert.equal(body.text.format.type, 'json_schema');
  assert.equal(body.text.format.strict, true);
  assert.equal(body.input[0].content[1].detail, 'high');

  const ok = extractOpenAIResponse({
    status: 'completed',
    output_text: JSON.stringify(sampleJson),
    usage: { input_tokens: 1800, output_tokens: 550, total_tokens: 2350 },
  });
  assert.equal(ok.usage.totalTokens, 2350);

  assert.throws(
    () =>
      extractOpenAIResponse({
        status: 'completed',
        output: [{ content: [{ type: 'refusal', refusal: 'Cannot process this image.' }] }],
      }),
    err => err.code === 'SAFETY_BLOCKED'
  );
});

test('testProviderConnection probes relay capability from json_schema -> json_object', async () => {
  const origFetch = globalThis.fetch;
  const seenFormats = [];
  globalThis.fetch = async (_url, opts) => {
    const payload = JSON.parse(opts.body);
    seenFormats.push(payload.response_format?.type || 'none');
    if (payload.response_format?.type === 'json_schema') {
      return jsonResponse({ error: { message: 'json_schema is not supported by this backend' } }, 422);
    }
    return jsonResponse({
      choices: [{ finish_reason: 'stop', message: { content: '{"ok":true,"color":"amber"}' } }],
    });
  };
  try {
    const res = await testProviderConnection({
      providerType: 'relay',
      baseUrl: 'https://relay.example.com',
      apiKey: 'sk-test',
      model: 'claude-sonnet-5-5',
      providerLabel: 'TestRelay',
    });
    assert.equal(res.ok, true);
    assert.equal(res.detectedCapability, 'json_object');
    assert.deepEqual(seenFormats, ['json_schema', 'json_object']);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('analyzeImage performs one automatic repair round and merges token usage', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  const broken = structuredClone(sampleJson);
  delete broken.lighting.shadows;

  globalThis.fetch = async (_url, opts) => {
    calls++;
    const payload = JSON.parse(opts.body);
    if (calls === 1) {
      return jsonResponse({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(broken) } }],
        usage: { prompt_tokens: 1000, completion_tokens: 300, total_tokens: 1300 },
      });
    }
    // Second call must contain repair message referencing the missing field
    const lastMsg = payload.messages[payload.messages.length - 1].content;
    assert.ok(lastMsg.includes('$.lighting.shadows'));
    return jsonResponse({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(sampleJson) } }],
      usage: { prompt_tokens: 1400, completion_tokens: 350, total_tokens: 1750 },
    });
  };

  try {
    const result = await analyzeImage({
      choice: {
        providerType: 'relay',
        providerLabel: 'Relay',
        baseUrl: 'https://relay.example.com/v1',
        apiKey: 'sk-test',
        model: 'gpt-5.4',
        displayLabel: 'Relay / gpt-5.4',
        capability: 'prompt_only',
      },
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: 'Reverse-engineer this image.',
    });
    assert.equal(calls, 2);
    assert.equal(result.repaired, true);
    assert.equal(result.partial, false);
    assert.equal(result.usage.totalTokens, 3050);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('analyzeImage falls back to partial prompt if schema still fails after repair', async () => {
  const origFetch = globalThis.fetch;
  const partialObj = { prompt: 'A usable standalone generation prompt.', image_type: 'photograph' };
  globalThis.fetch = async () =>
    jsonResponse({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(partialObj) } }],
      usage: { prompt_tokens: 500, completion_tokens: 100, total_tokens: 600 },
    });

  try {
    const result = await analyzeImage({
      choice: {
        providerType: 'relay',
        providerLabel: 'Relay',
        baseUrl: 'https://relay.example.com/v1',
        apiKey: 'sk-test',
        model: 'weak-model',
        displayLabel: 'Relay / weak-model',
        capability: 'prompt_only',
      },
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: 'Reverse-engineer this image.',
    });
    assert.equal(result.partial, true);
    assert.equal(result.prompt, 'A usable standalone generation prompt.');
    assert.ok(result.validationErrors.length > 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('relay buildRelayRequestBody respects all 3 capability modes', () => {
  const s1 = buildRelayRequestBody({ model: 'm', imageBase64: 'x', mime: 'image/png', userMessage: 'u', capability: 'json_schema' });
  assert.equal(s1.response_format.type, 'json_schema');
  const s2 = buildRelayRequestBody({ model: 'm', imageBase64: 'x', mime: 'image/png', userMessage: 'u', capability: 'json_object' });
  assert.equal(s2.response_format.type, 'json_object');
  const s3 = buildRelayRequestBody({ model: 'm', imageBase64: 'x', mime: 'image/png', userMessage: 'u', capability: 'prompt_only' });
  assert.equal(s3.response_format, undefined);
});

test('analyzeImage sends Chinese system prompt and returns language="zh" when configured', async () => {
  const origFetch = globalThis.fetch;
  let capturedSystem = '';
  globalThis.fetch = async (_url, opts) => {
    const payload = JSON.parse(opts.body);
    capturedSystem = payload.systemInstruction?.parts?.[0]?.text || '';
    return jsonResponse({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(sampleJsonZh) }] } }],
      usageMetadata: { promptTokenCount: 1600, candidatesTokenCount: 700, totalTokenCount: 2300 },
    });
  };
  try {
    const res = await analyzeImage({
      choice: {
        providerType: 'gemini',
        providerLabel: 'Gemini 官方',
        apiKey: 'AIzaTest',
        model: 'gemini-4-carbon',
        displayLabel: 'gemini-4-carbon',
      },
      imageBase64: TEST_IMAGE_PNG_BASE64,
      mime: 'image/png',
      userMessage: '请反推中文提示词',
      language: 'zh',
    });
    assert.ok(capturedSystem.includes('简体中文'));
    assert.equal(res.language, 'zh');
    assert.equal(res.partial, false);
    assert.ok(/[\u4e00-\u9fa5]/.test(res.prompt));
  } finally {
    globalThis.fetch = origFetch;
  }
});
