import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeExactRatio,
  computeNearestRatio,
  sanitizePageHint,
  buildUserMessage,
  buildRepairMessage,
} from '../src/shared/ratio.js';
import { parseImageHeader, ImageHeaderError } from '../src/shared/image-header.js';
import {
  extractJsonFromText,
  validateReversePromptResult,
  buildCopyableJson,
} from '../src/shared/validate.js';
import { computeTargetDimensions, preprocessImageBlob } from '../src/sidepanel/preprocess.js';
import {
  normalizeSettings,
  listConfiguredModelChoices,
  saveSettings,
  patchSettings,
  loadSettings,
  saveLastRecord,
  updateLastRecordUiState,
  loadLastRecord,
  clearAllCache,
  getCacheSummary,
  putPendingTask,
} from '../src/shared/storage.js';
import {
  COMMON_ASPECT_RATIOS,
  LAST_IMAGE_STORAGE_KEY,
  LAST_RECORD_STORAGE_KEY,
  MAX_MODEL_PIXELS,
  MAX_PASSTHROUGH_BYTES,
} from '../src/shared/constants.js';
import { normalizeThemeMode, resolveEffectiveTheme } from '../src/shared/theme.js';
import {
  MESSAGES,
  normalizeUiLanguage,
  resolveUiLanguage,
  setUiLanguage,
  t,
} from '../src/shared/i18n.js';
import {
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_ZH,
  API_OUTPUT_SCHEMA,
  getPromptBundle,
} from '../src/prompts/bundled.js';
import { registerMenus, safePutPendingTask } from '../src/background/service-worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');

test('bundled prompts are synced from 反推指令/', () => {
  assert.ok(SYSTEM_PROMPT.length > 5000);
  assert.equal(API_OUTPUT_SCHEMA.$schema, undefined);
  assert.equal(API_OUTPUT_SCHEMA.additionalProperties, false);
  assert.equal(API_OUTPUT_SCHEMA.required.length, 14);
});

test('aspect ratio calculations match spec across all 17 ratios', () => {
  assert.equal(COMMON_ASPECT_RATIOS.length, 17);
  assert.equal(new Set(COMMON_ASPECT_RATIOS.map(r => r.label)).size, 17);

  assert.equal(computeExactRatio(1200, 1200), '1:1');
  assert.equal(computeExactRatio(1920, 1080), '16:9');
  assert.equal(computeExactRatio(1080, 1350), '4:5');
  assert.equal(computeExactRatio(1234, 567), '2.18:1');
  assert.equal(computeExactRatio(567, 1234), '1:2.18');

  assert.equal(computeNearestRatio(600, 600), '1:1');
  assert.equal(computeNearestRatio(1080, 1350), '4:5');
  assert.equal(computeNearestRatio(1350, 1080), '5:4');
  assert.equal(computeNearestRatio(1200, 1600), '3:4');
  assert.equal(computeNearestRatio(1600, 1200), '4:3');
  assert.equal(computeNearestRatio(800, 1190), '2:3');
  assert.equal(computeNearestRatio(1500, 1000), '3:2');
  assert.equal(computeNearestRatio(1200, 1920), '10:16');
  assert.equal(computeNearestRatio(2880, 1800), '16:10');
  assert.equal(computeNearestRatio(1080, 1920), '9:16');
  assert.equal(computeNearestRatio(1920, 1080), '16:9');
  assert.equal(computeNearestRatio(1080, 2160), '1:2');
  assert.equal(computeNearestRatio(2160, 1080), '2:1');
  assert.equal(computeNearestRatio(1080, 2520), '9:21');
  assert.equal(computeNearestRatio(2560, 1080), '21:9');
  assert.equal(computeNearestRatio(1000, 3000), '1:3');
  assert.equal(computeNearestRatio(3000, 1000), '3:1');
});

test('sanitizePageHint filters junk and preserves useful alt text', () => {
  assert.equal(sanitizePageHint(''), '');
  assert.equal(sanitizePageHint('img'), '');
  assert.equal(sanitizePageHint('Image 1'), '');
  assert.equal(sanitizePageHint('DSC_0192.jpg'), '');
  assert.equal(sanitizePageHint('https://example.com/a.jpg'), '');
  assert.equal(sanitizePageHint('ab'), '');
  assert.equal(sanitizePageHint('a9f3e210bc45'), '');
  assert.equal(sanitizePageHint('Golden "sunflower" bouquet'), "Golden 'sunflower' bouquet");
  assert.equal(sanitizePageHint('Warm floral bouquet '.repeat(20)).length, 120);
});

test('buildUserMessage handles conditional tags cleanly', () => {
  const simple = buildUserMessage({
    srcWidth: 600,
    srcHeight: 600,
    sentWidth: 600,
    sentHeight: 600,
    focus: 'product',
  });
  assert.ok(simple.message.includes('600x600 px, aspect ratio 1:1'));
  assert.ok(simple.message.includes('Focus: product'));
  assert.ok(!simple.message.includes('downscaled'));
  assert.ok(!simple.message.includes('captured from the screen'));
  assert.ok(!simple.message.includes('Page hint'));

  const full = buildUserMessage({
    srcWidth: 3000,
    srcHeight: 2000,
    sentWidth: 1732,
    sentHeight: 1154,
    focus: 'auto',
    resized: true,
    screenshot: true,
    pageHint: 'Handmade ceramic teapot on oak table',
  });
  assert.ok(full.message.includes('downscaled to 1732x1154 px'));
  assert.ok(full.message.includes('captured from the screen'));
  assert.ok(full.message.includes('Handmade ceramic teapot on oak table'));
  assert.ok(buildRepairMessage('Missing $.prompt').includes('Missing $.prompt'));
});

test('parseImageHeader reads real sample JPEG and icon-128.png', () => {
  const sampleJpgPath = path.join(extRoot, 'tests', 'fixtures', 'sample-600x600.jpg');
  const sampleBuf = fs.readFileSync(sampleJpgPath);
  const jpgInfo = parseImageHeader(sampleBuf.buffer.slice(sampleBuf.byteOffset, sampleBuf.byteOffset + sampleBuf.byteLength));
  assert.equal(jpgInfo.mime, 'image/jpeg');
  assert.equal(jpgInfo.width, 600);
  assert.equal(jpgInfo.height, 600);
  assert.equal(jpgInfo.orientation, 1);
  assert.equal(jpgInfo.hasAlpha, false);

  const iconPath = path.join(extRoot, 'assets', 'icon-128.png');
  const iconBuf = fs.readFileSync(iconPath);
  const pngInfo = parseImageHeader(iconBuf.buffer.slice(iconBuf.byteOffset, iconBuf.byteOffset + iconBuf.byteLength));
  assert.equal(pngInfo.mime, 'image/png');
  assert.equal(pngInfo.width, 128);
  assert.equal(pngInfo.height, 128);
  assert.equal(pngInfo.hasAlpha, true);
  assert.equal(pngInfo.animated, false);
});

test('parseImageHeader handles EXIF rotated JPEG, SOF9, GIF, WebP, AVIF, and rejects HEIC', () => {
  // Minimal JPEG with APP1 EXIF Orientation = 6 (90deg CW) + SOF9 (200x100 raw -> 100x200 oriented)
  const exifPayload = Buffer.from([
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // Exif\0\0
    0x49, 0x49, 0x2a, 0x00,             // II, 42
    0x08, 0x00, 0x00, 0x00,             // IFD0 offset = 8
    0x01, 0x00,                         // 1 entry
    0x12, 0x01, 0x03, 0x00,             // tag 0x0112 (Orientation), SHORT
    0x01, 0x00, 0x00, 0x00,             // count 1
    0x06, 0x00, 0x00, 0x00,             // value 6
  ]);
  const app1Len = exifPayload.length + 2;
  const jpg = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]),
    exifPayload,
    // SOF9 (0xC9) segment: len 11, precision 8, height 100 (0x0064), width 200 (0x00C8)
    Buffer.from([0xff, 0xc9, 0x00, 0x0b, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x01, 0x01, 0x11, 0x00]),
    Buffer.from([0xff, 0xd9]),
  ]);
  const jInfo = parseImageHeader(jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.byteLength));
  assert.equal(jInfo.orientation, 6);
  assert.equal(jInfo.width, 100);
  assert.equal(jInfo.height, 200);

  // JPEG with APP1 EXIF (Orientation=6) followed by a second APP1 XMP segment must preserve orientation=6
  const xmpPayload = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>', 'utf8');
  const xmpLen = xmpPayload.length + 2;
  const jpgWithXmp = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]),
    exifPayload,
    Buffer.from([0xff, 0xe1, (xmpLen >> 8) & 0xff, xmpLen & 0xff]),
    xmpPayload,
    Buffer.from([0xff, 0xc9, 0x00, 0x0b, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x01, 0x01, 0x11, 0x00]),
    Buffer.from([0xff, 0xd9]),
  ]);
  const jXmpInfo = parseImageHeader(
    jpgWithXmp.buffer.slice(jpgWithXmp.byteOffset, jpgWithXmp.byteOffset + jpgWithXmp.byteLength)
  );
  assert.equal(jXmpInfo.orientation, 6);
  assert.equal(jXmpInfo.width, 100);
  assert.equal(jXmpInfo.height, 200);

  // GIF89a 320x240
  const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00, 0x00, 0x00]);
  const gInfo = parseImageHeader(gif.buffer.slice(gif.byteOffset, gif.byteOffset + gif.byteLength));
  assert.equal(gInfo.mime, 'image/gif');
  assert.equal(gInfo.width, 320);
  assert.equal(gInfo.height, 240);
  assert.equal(gInfo.animated, true);

  // WebP VP8X (alpha + anim, 800x600)
  const webp = Buffer.alloc(30);
  webp.write('RIFF', 0);
  webp.writeUInt32LE(22, 4);
  webp.write('WEBP', 8);
  webp.write('VP8X', 12);
  webp.writeUInt32LE(10, 16);
  webp[20] = 0x12; // alpha (0x10) | anim (0x02)
  // width-1 = 799 (0x00031F), height-1 = 599 (0x000257)
  webp[24] = 0x1f; webp[25] = 0x03; webp[26] = 0x00;
  webp[27] = 0x57; webp[28] = 0x02; webp[29] = 0x00;
  const wInfo = parseImageHeader(webp.buffer.slice(webp.byteOffset, webp.byteOffset + webp.byteLength));
  assert.equal(wInfo.mime, 'image/webp');
  assert.equal(wInfo.width, 800);
  assert.equal(wInfo.height, 600);
  assert.equal(wInfo.hasAlpha, true);
  assert.equal(wInfo.animated, true);

  // AVIF with ftyp + meta -> iprp -> ipco -> ispe (1440x960)
  const ispe = Buffer.alloc(20);
  ispe.writeUInt32BE(20, 0); ispe.write('ispe', 4);
  ispe.writeUInt32BE(1440, 12); ispe.writeUInt32BE(960, 16);
  const ipco = Buffer.concat([Buffer.alloc(8), ispe]);
  ipco.writeUInt32BE(ipco.length, 0); ipco.write('ipco', 4);
  const iprp = Buffer.concat([Buffer.alloc(8), ipco]);
  iprp.writeUInt32BE(iprp.length, 0); iprp.write('iprp', 4);
  const meta = Buffer.concat([Buffer.alloc(12), iprp]);
  meta.writeUInt32BE(meta.length, 0); meta.write('meta', 4);
  const ftypAvif = Buffer.alloc(20);
  ftypAvif.writeUInt32BE(20, 0); ftypAvif.write('ftyp', 4); ftypAvif.write('avif', 8); ftypAvif.write('mif1', 16);
  const avif = Buffer.concat([ftypAvif, meta]);
  const aInfo = parseImageHeader(avif.buffer.slice(avif.byteOffset, avif.byteOffset + avif.byteLength));
  assert.equal(aInfo.mime, 'image/avif');
  assert.equal(aInfo.width, 1440);
  assert.equal(aInfo.height, 960);

  // HEIC rejection
  const heic = Buffer.alloc(24);
  heic.writeUInt32BE(24, 0); heic.write('ftyp', 4); heic.write('heic', 8); heic.write('mif1', 16);
  assert.throws(
    () => parseImageHeader(heic.buffer.slice(heic.byteOffset, heic.byteOffset + heic.byteLength)),
    err => err instanceof ImageHeaderError && err.code === 'UNSUPPORTED_HEIC'
  );
});

test('computeTargetDimensions respects 5 MP ceiling without enlarging', async () => {
  assert.equal(MAX_MODEL_PIXELS, 5_000_000);
  assert.equal(MAX_PASSTHROUGH_BYTES, 12 * 1024 * 1024);
  assert.deepEqual(computeTargetDimensions(1200, 1200), { width: 1200, height: 1200, resized: false });
  assert.deepEqual(computeTargetDimensions(2000, 1500), { width: 2000, height: 1500, resized: false });
  assert.deepEqual(computeTargetDimensions(2500, 2000), { width: 2500, height: 2000, resized: false });

  const r1 = computeTargetDimensions(3000, 2000);
  assert.equal(r1.resized, true);
  assert.equal(r1.width, 2738);
  assert.equal(r1.height, 1825);
  assert.ok(r1.width * r1.height <= 5_000_000);

  const r2 = computeTargetDimensions(6000, 4000);
  assert.equal(r2.resized, true);
  assert.ok(r2.width * r2.height <= 5_000_000);
  assert.ok(r2.width * r2.height > 4_950_000);

  // Real JPEG under 5 MP & 12 MiB passes through raw bytes untouched
  const sampleJpgPath = path.join(extRoot, 'tests', 'fixtures', 'sample-600x600.jpg');
  const sampleBuf = fs.readFileSync(sampleJpgPath);
  const processed = await preprocessImageBlob(new Blob([sampleBuf], { type: 'image/jpeg' }));
  assert.equal(processed.passthrough, true);
  assert.equal(processed.resized, false);
  assert.equal(processed.srcWidth, 600);
  assert.equal(processed.srcHeight, 600);
  assert.equal(processed.sentBytes, sampleBuf.byteLength);
  assert.equal(processed.nearestRatio, '1:1');
});

test('manifest v1.0.0 and Chrome _locales files are valid and complete', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.0');
  assert.equal(pkg.version, '1.0.0');
  assert.equal(pkg.name, 'prompt-lens-extension');
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.content_scripts[0].run_at, 'document_idle');
  assert.equal(manifest.permissions.includes('tabs'), false);
  assert.equal(manifest.permissions.includes('activeTab'), false);

  const manifestText = JSON.stringify(manifest);
  const msgKeys = [...new Set([...manifestText.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)].map(m => m[1]))];
  assert.ok(msgKeys.length >= 4);

  for (const locale of ['en', 'zh_CN', 'zh_TW']) {
    const messagesPath = path.join(extRoot, '_locales', locale, 'messages.json');
    const messages = JSON.parse(fs.readFileSync(messagesPath, 'utf8'));
    for (const key of [...msgKeys, 'contextMenuTitle']) {
      assert.ok(messages[key]?.message?.trim(), `Missing ${key} in _locales/${locale}/messages.json`);
    }
    assert.ok(messages.extShortName.message.length <= 12, `extShortName too long in ${locale}`);
    assert.ok(messages.extDescription.message.length <= 132, `extDescription too long in ${locale}`);
  }

  const enMsgs = JSON.parse(fs.readFileSync(path.join(extRoot, '_locales', 'en', 'messages.json'), 'utf8'));
  const zhMsgs = JSON.parse(fs.readFileSync(path.join(extRoot, '_locales', 'zh_CN', 'messages.json'), 'utf8'));
  assert.equal(enMsgs.extName.message, 'Prompt Lens - Image to Prompt');
  assert.equal(zhMsgs.extName.message, '词镜 · Prompt Lens');
});

test('validateReversePromptResult validates reference bouquet sample and catches errors', () => {
  const samplePath = path.resolve(extRoot, '..', '反推指令', '示例输出_花束.json');
  const sample = JSON.parse(fs.readFileSync(samplePath, 'utf8'));

  const ok = validateReversePromptResult(sample);
  assert.equal(ok.valid, true, ok.errors.join('; '));

  // Copyable JSON strips `uncertain` and syncs edited prompt
  const copyable = buildCopyableJson(sample, 'Edited custom prompt');
  assert.equal('uncertain' in copyable, false);
  assert.equal(copyable.prompt, 'Edited custom prompt');
  assert.equal(sample.prompt !== 'Edited custom prompt', true); // original untouched

  // Extract from fenced / prose-wrapped text
  const wrapped = 'Sure! Here is the JSON:\n```json\n' + JSON.stringify(sample) + '\n```\nHope this helps!';
  const extracted = extractJsonFromText(wrapped);
  assert.equal(extracted.ok, true);
  assert.equal(validateReversePromptResult(extracted.data).valid, true);

  // Invalid cases
  const bad = structuredClone(sample);
  delete bad.lighting.shadows;
  bad.extra_field = 'nope';
  bad.image_type = 'anime';
  const badCheck = validateReversePromptResult(bad);
  assert.equal(badCheck.valid, false);
  assert.ok(badCheck.errors.some(e => e.includes('$.lighting.shadows')));
  assert.ok(badCheck.errors.some(e => e.includes('$.extra_field')));
  assert.ok(badCheck.errors.some(e => e.includes('$.image_type')));
});

test('storage settings normalize and flatten configured model choices', () => {
  const s = normalizeSettings({
    gemini: { apiKey: 'AIzaTest', models: ['gemini-4-carbon'] },
    openai: { apiKey: '', models: ['gpt-5.4'] },
    relays: [
      {
        id: 'r1',
        name: '主力中转',
        baseUrl: 'https://relay.test/v1',
        apiKey: 'sk-relay',
        models: ['claude-sonnet-5-5', 'gpt-5.4'],
        capability: 'json_object',
      },
      {
        id: 'r2',
        name: '未配密钥',
        baseUrl: 'https://relay2.test',
        apiKey: '',
        models: ['foo'],
      },
    ],
  });
  const choices = listConfiguredModelChoices(s);
  assert.equal(choices.length, 3);
  assert.equal(choices[0].ref, 'gemini:gemini-4-carbon');
  assert.equal(choices[1].displayLabel, '主力中转 / claude-sonnet-5-5');
  assert.equal(choices[1].capability, 'json_object');
  // Default preferences
  assert.equal(s.outputLanguage, 'en');
  assert.equal(s.theme, 'light');
  assert.equal(s.uiLanguage, 'auto');
  assert.equal(normalizeSettings({ uiLanguage: 'en' }).uiLanguage, 'en');
  assert.equal(normalizeSettings({ uiLanguage: 'zh' }).uiLanguage, 'zh');
  assert.equal(normalizeSettings({ uiLanguage: 'invalid' }).uiLanguage, 'auto');
});

test('Chinese reverse-prompt bundle and bouquet ZH sample pass strict schema validation', () => {
  assert.ok(SYSTEM_PROMPT_ZH.length > 2500);
  assert.equal(getPromptBundle('zh').systemPrompt, SYSTEM_PROMPT_ZH);
  assert.equal(getPromptBundle('en').systemPrompt, SYSTEM_PROMPT);

  const zhMsg = buildUserMessage({
    srcWidth: 1200,
    srcHeight: 1500,
    sentWidth: 1200,
    sentHeight: 1500,
    focus: 'product',
    screenshot: true,
    language: 'zh',
  });
  assert.ok(zhMsg.message.includes('简体中文'));
  assert.ok(zhMsg.message.includes('1200x1500'));
  assert.ok(zhMsg.message.includes('屏幕截取'));
  assert.ok(buildRepairMessage('Missing $.prompt', 'zh').includes('Missing $.prompt'));

  const sampleZhPath = path.resolve(extRoot, '..', '反推指令', '示例输出_花束_中文.json');
  const sampleZh = JSON.parse(fs.readFileSync(sampleZhPath, 'utf8'));
  const check = validateReversePromptResult(sampleZh);
  assert.equal(check.valid, true, check.errors.join('; '));
  assert.equal(sampleZh.image_type, 'photograph');
  assert.ok(/[\u4e00-\u9fa5]/.test(sampleZh.prompt));
  assert.ok(/[\u4e00-\u9fa5]/.test(sampleZh.lighting.key_light));
});

test('theme helper defaults to light and resolves light/dark/system accurately', () => {
  assert.equal(normalizeThemeMode(undefined), 'light');
  assert.equal(normalizeThemeMode('invalid'), 'light');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});

test('split text/image cache keeps only latest entry, updates text without rewriting image, survives quota fallback, and clearAllCache preserves keys', async () => {
  const localMap = new Map();
  const sessionMap = new Map();
  const writeCounts = { text: 0, image: 0 };
  let failImageKeySet = false;

  const makeArea = (map, trackLocal = false) => ({
    async get(keys) {
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) out[k] = map.get(k);
        return out;
      }
      return { [keys]: map.get(keys) };
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) {
        if (trackLocal && k === LAST_IMAGE_STORAGE_KEY && failImageKeySet) {
          throw new Error('QUOTA_BYTES quota exceeded');
        }
        if (trackLocal && k === LAST_RECORD_STORAGE_KEY) writeCounts.text++;
        if (trackLocal && k === LAST_IMAGE_STORAGE_KEY) writeCounts.image++;
        map.set(k, structuredClone(v));
      }
    },
    async remove(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) map.delete(k);
    },
  });

  const origChrome = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: makeArea(localMap, true),
      session: makeArea(sessionMap, false),
    },
  };

  try {
    setUiLanguage('zh');
    await saveSettings({
      gemini: { apiKey: 'AIzaKeepMe', models: ['gemini-4-carbon'] },
      outputLanguage: 'zh',
      theme: 'dark',
    });

    // patchSettings only updates requested field
    await patchSettings({ outputLanguage: 'en' });
    const patched = await loadSettings();
    assert.equal(patched.outputLanguage, 'en');
    assert.equal(patched.theme, 'dark');
    assert.equal(patched.gemini.apiKey, 'AIzaKeepMe');

    await saveLastRecord(
      { savedAt: 1000, result: { prompt: 'first prompt', model: 'Gemini' } },
      { imageBase64: 'AAA', mime: 'image/jpeg' }
    );
    const first = await loadLastRecord();
    assert.equal(first.result.prompt, 'first prompt');
    assert.equal(first.imagePayload.imageBase64, 'AAA');
    assert.equal(writeCounts.image, 1);

    // Lightweight UI edit updates ONLY text key, NEVER rewrites image key
    await updateLastRecordUiState({ editedPrompt: 'edited prompt', promptModified: true, activeTab: 'json' });
    assert.equal(writeCounts.image, 1);
    const afterEdit = await loadLastRecord();
    assert.equal(afterEdit.editedPrompt, 'edited prompt');
    assert.equal(afterEdit.activeTab, 'json');
    assert.equal(afterEdit.imagePayload.imageBase64, 'AAA');

    // Second full save overwrites first (never accumulates)
    await saveLastRecord(
      { savedAt: 2000, result: { prompt: 'second prompt', model: 'Gemini' } },
      { imageBase64: 'BBB', mime: 'image/jpeg' }
    );
    const second = await loadLastRecord();
    assert.equal(second.result.prompt, 'second prompt');
    assert.equal(second.imagePayload.imageBase64, 'BBB');

    const summary = await getCacheSummary();
    assert.equal(summary.hasRecord, true);
    assert.ok(summary.bytes > 0);
    assert.equal(summary.model, 'Gemini');

    // Quota fallback strips image instead of throwing and records explicit reason
    failImageKeySet = true;
    const saved = await saveLastRecord(
      { savedAt: 3000, result: { prompt: 'third prompt', model: 'Gemini' } },
      { imageBase64: 'HUGE_PNG', mime: 'image/png' }
    );
    failImageKeySet = false;
    assert.equal(saved.ok, true);
    assert.equal(saved.imageSaved, false);
    assert.equal(saved.imageOmittedCode, 'omitted');
    assert.ok(saved.imageOmittedReason.includes('未缓存'));
    const degraded = await loadLastRecord();
    assert.equal(degraded.result.prompt, 'third prompt');
    assert.equal(degraded.imagePayload, null);
    assert.equal(degraded.imageOmittedCode, 'omitted');
    assert.ok(degraded.imageOmittedReason.includes('未缓存'));

    // Quota fallback in English mode emits localized English notice
    setUiLanguage('en');
    failImageKeySet = true;
    const savedEn = await saveLastRecord(
      { savedAt: 3100, result: { prompt: 'fourth prompt', model: 'Gemini' } },
      { imageBase64: 'HUGE_PNG', mime: 'image/png' }
    );
    failImageKeySet = false;
    assert.equal(savedEn.ok, true);
    assert.equal(savedEn.imageOmittedCode, 'omitted');
    assert.ok(savedEn.imageOmittedReason.includes('too large'));

    // clearAllCache wipes text record + image + pendingTask but preserves API keys & preferences
    await putPendingTask({ taskId: 't1' });
    await clearAllCache();
    assert.equal(await loadLastRecord(), null);
    assert.equal((await getCacheSummary()).hasRecord, false);
    assert.equal(sessionMap.size, 0);

    const stillThere = await loadSettings();
    assert.equal(stillThere.gemini.apiKey, 'AIzaKeepMe');
    assert.equal(stillThere.outputLanguage, 'en');
    assert.equal(stillThere.theme, 'dark');
  } finally {
    setUiLanguage('auto');
    globalThis.chrome = origChrome;
  }
});

test('registerMenus serializes concurrent calls and avoids duplicate context menu ID errors', async () => {
  const origChrome = globalThis.chrome;
  const menuIds = new Set();
  const createdTitles = [];
  const duplicateErrors = [];
  let updatedCount = 0;

  globalThis.chrome = {
    i18n: {
      getMessage: key => (key === 'contextMenuTitle' ? '反推提示词' : ''),
    },
    sidePanel: {
      setPanelBehavior: async () => {},
    },
    runtime: {
      lastError: undefined,
    },
    contextMenus: {
      removeAll(cb) {
        setTimeout(() => {
          menuIds.clear();
          globalThis.chrome.runtime.lastError = undefined;
          cb?.();
        }, 5);
      },
      create(props, cb) {
        setTimeout(() => {
          if (menuIds.has(props.id)) {
            const err = { message: `Cannot create item with duplicate id ${props.id}` };
            duplicateErrors.push(err.message);
            globalThis.chrome.runtime.lastError = err;
          } else {
            menuIds.add(props.id);
            createdTitles.push(props.title);
            globalThis.chrome.runtime.lastError = undefined;
          }
          cb?.();
          globalThis.chrome.runtime.lastError = undefined;
        }, 5);
      },
      update(_id, _props, cb) {
        updatedCount++;
        globalThis.chrome.runtime.lastError = undefined;
        cb?.();
      },
    },
  };

  try {
    // Fire two concurrent calls (simulating onInstalled + onStartup firing together)
    await Promise.all([registerMenus(), registerMenus()]);
    assert.equal(duplicateErrors.length, 0);
    assert.equal(menuIds.size, 1);
    assert.equal(updatedCount, 0);

    // Explicit uiLanguage override switches context menu title cleanly
    await registerMenus('en');
    assert.equal(createdTitles.at(-1), 'Reverse Image Prompt');
    await registerMenus('zh');
    assert.equal(createdTitles.at(-1), '反推提示词');
  } finally {
    setUiLanguage('auto');
    globalThis.chrome = origChrome;
  }
});

test('safePutPendingTask falls back to stripping dataUrl when session storage quota rejects', async () => {
  const origChrome = globalThis.chrome;
  let stored = null;
  let setCalls = 0;

  globalThis.chrome = {
    storage: {
      session: {
        async set(obj) {
          setCalls++;
          const task = Object.values(obj)[0];
          if (task?.dataUrl && task.dataUrl.length > 100) {
            throw new Error('QUOTA_BYTES exceeded');
          }
          stored = task;
        },
      },
    },
  };

  try {
    await safePutPendingTask({
      taskId: 'big-canvas',
      found: true,
      kind: 'canvas',
      urls: [],
      dataUrl: 'data:image/png;base64,' + 'A'.repeat(200),
    });
    assert.equal(setCalls, 2);
    assert.equal(stored.taskId, 'big-canvas');
    assert.equal(stored.dataUrl, null);
  } finally {
    globalThis.chrome = origChrome;
  }
});

test('bilingual i18n dictionary has 100% EN/ZH parity and all HTML/JS keys exist', () => {
  const zhKeys = Object.keys(MESSAGES.zh).sort();
  const enKeys = Object.keys(MESSAGES.en).sort();
  assert.deepEqual(enKeys, zhKeys, 'MESSAGES.en and MESSAGES.zh must have identical keys');
  assert.ok(zhKeys.length >= 150);

  const INTENTIONAL_EN_CJK_KEYS = new Set(['langQuickZh', 'optOutputLangZh', 'optUiLangZh']);

  const extractPlaceholders = str =>
    [...new Set([...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]))].sort();

  for (const key of zhKeys) {
    const zhVal = MESSAGES.zh[key];
    const enVal = MESSAGES.en[key];
    assert.equal(typeof zhVal, 'string', `zh.${key} must be a string`);
    assert.equal(typeof enVal, 'string', `en.${key} must be a string`);
    assert.ok(zhVal.trim().length > 0, `zh.${key} must be non-empty`);
    assert.ok(enVal.trim().length > 0, `en.${key} must be non-empty`);
    assert.deepEqual(
      extractPlaceholders(enVal),
      extractPlaceholders(zhVal),
      `Placeholder mismatch for i18n key "${key}"`
    );
    if (!INTENTIONAL_EN_CJK_KEYS.has(key)) {
      assert.equal(
        /[\u4e00-\u9fa5]/.test(enVal),
        false,
        `Unexpected Chinese characters in MESSAGES.en.${key}: "${enVal}"`
      );
    }
  }

  // Verify every data-i18n* attribute in sidepanel.html & options.html exists in MESSAGES
  const htmlFiles = [
    path.join(extRoot, 'src', 'sidepanel', 'sidepanel.html'),
    path.join(extRoot, 'src', 'options', 'options.html'),
  ];
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const attrMatches = [...html.matchAll(/data-i18n(?:-[a-z]+)?="([A-Za-z0-9_]+)"/g)];
    assert.ok(attrMatches.length > 10, `Expected data-i18n attributes in ${path.basename(file)}`);
    for (const m of attrMatches) {
      const key = m[1];
      assert.ok(
        Object.prototype.hasOwnProperty.call(MESSAGES.en, key),
        `Unknown data-i18n key "${key}" in ${path.basename(file)}`
      );
    }
  }

  // Verify every literal t('...') and labelKey: '...' in src/**/*.js exists in MESSAGES
  function walkJs(dir) {
    let out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out = out.concat(walkJs(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  }

  for (const jsFile of walkJs(path.join(extRoot, 'src'))) {
    if (jsFile.endsWith('bundled.js')) continue;
    const src = fs.readFileSync(jsFile, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*['"]([A-Za-z0-9_]+)['"]/g)) {
      const key = m[1];
      assert.ok(
        Object.prototype.hasOwnProperty.call(MESSAGES.en, key),
        `Unknown t('${key}') in ${path.relative(extRoot, jsFile)}`
      );
    }
    for (const m of src.matchAll(/\blabelKey:\s*['"]([A-Za-z0-9_]+)['"]/g)) {
      const key = m[1];
      assert.ok(
        Object.prototype.hasOwnProperty.call(MESSAGES.en, key),
        `Unknown labelKey '${key}' in ${path.relative(extRoot, jsFile)}`
      );
    }
  }

  // Verify runtime language resolution & interpolation
  assert.equal(normalizeUiLanguage('zh'), 'zh');
  assert.equal(normalizeUiLanguage('en'), 'en');
  assert.equal(normalizeUiLanguage('auto'), 'auto');
  assert.equal(normalizeUiLanguage('fr'), 'auto');
  assert.equal(resolveUiLanguage('en'), 'en');
  assert.equal(resolveUiLanguage('zh'), 'zh');

  try {
    setUiLanguage('en');
    assert.equal(t('copyPrompt'), 'Copy Prompt');
    assert.equal(
      t('metaResult', { model: 'Gemini', lang: 'EN', sec: '2.1', tokens: ' · 500 tokens' }),
      'Gemini · EN · 2.1s · 500 tokens'
    );
    setUiLanguage('zh');
    assert.equal(t('copyPrompt'), '复制生图提示词');
    assert.equal(
      t('metaResult', { model: 'Gemini', lang: 'EN', sec: '2.1', tokens: ' · 500 tokens' }),
      'Gemini · EN · 2.1 秒 · 500 tokens'
    );
  } finally {
    setUiLanguage('auto');
  }
});
