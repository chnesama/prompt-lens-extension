import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  LAST_IMAGE_STORAGE_KEY,
  LAST_RECORD_STORAGE_KEY,
  THEME_PRELOAD_LOCAL_KEY,
} from '../src/shared/constants.js';
import {
  saveSettings,
  saveLastRecord,
  loadLastRecord,
  putPendingTask,
  clearAllCache,
} from '../src/shared/storage.js';
import { TEST_IMAGE_PNG_BASE64 } from '../src/providers/index.js';
import { setUiLanguage } from '../src/shared/i18n.js';
import { createSidepanelApp } from '../src/sidepanel/sidepanel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const sampleJson = JSON.parse(
  fs.readFileSync(path.resolve(extRoot, '..', '反推指令', '示例输出_花束.json'), 'utf8')
);
const sampleJsonZh = JSON.parse(
  fs.readFileSync(path.resolve(extRoot, '..', '反推指令', '示例输出_花束_中文.json'), 'utf8')
);

/**
 * Minimal faithful DOM & Chrome storage harness so we can test the REAL
 * sidepanel.js close -> reopen restore lifecycle in Node with zero dependencies.
 */
function createDomAndChromeHarness() {
  const localMap = new Map();
  const sessionMap = new Map();
  const listeners = new Set();
  const writeCounts = { text: 0, image: 0 };

  function emitChange(changes, areaName) {
    for (const fn of [...listeners]) {
      fn(changes, areaName);
    }
  }

  function makeArea(map, areaName) {
    return {
      async get(keys) {
        if (Array.isArray(keys)) {
          const out = {};
          for (const k of keys) out[k] = map.has(k) ? structuredClone(map.get(k)) : undefined;
          return out;
        }
        return { [keys]: map.has(keys) ? structuredClone(map.get(keys)) : undefined };
      },
      async set(obj) {
        const changes = {};
        for (const [k, v] of Object.entries(obj)) {
          if (areaName === 'local' && k === LAST_RECORD_STORAGE_KEY) writeCounts.text++;
          if (areaName === 'local' && k === LAST_IMAGE_STORAGE_KEY) writeCounts.image++;
          const oldValue = map.has(k) ? structuredClone(map.get(k)) : undefined;
          const nextValue = structuredClone(v);
          map.set(k, nextValue);
          changes[k] = { oldValue, newValue: structuredClone(nextValue) };
        }
        emitChange(changes, areaName);
      },
      async remove(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        const changes = {};
        for (const k of list) {
          if (map.has(k)) {
            const oldValue = structuredClone(map.get(k));
            map.delete(k);
            changes[k] = { oldValue, newValue: undefined };
          }
        }
        if (Object.keys(changes).length) emitChange(changes, areaName);
      },
    };
  }

  const fakeChrome = {
    storage: {
      local: makeArea(localMap, 'local'),
      session: makeArea(sessionMap, 'session'),
      onChanged: {
        addListener(fn) {
          listeners.add(fn);
        },
        removeListener(fn) {
          listeners.delete(fn);
        },
      },
    },
    runtime: { openOptionsPage() {} },
  };

  function makeElement(tag = 'div', id = '') {
    const attrs = new Map();
    const classes = new Set();
    const eventMap = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      id,
      hidden: false,
      disabled: false,
      open: false,
      value: '',
      src: '',
      title: '',
      textContent: '',
      tabIndex: 0,
      style: {},
      dataset: {},
      children,
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (force) {
            classes.add(c);
          } else {
            classes.delete(c);
          }
        },
      },
      get innerHTML() { return this._html || ''; },
      set innerHTML(v) {
        this._html = String(v);
        if (v === '') children.length = 0;
      },
      appendChild(child) {
        children.push(child);
        return child;
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) {
        attrs.delete(k);
        if (k === 'src') this.src = '';
      },
      addEventListener(type, fn) {
        if (!eventMap.has(type)) eventMap.set(type, []);
        eventMap.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        for (const fn of eventMap.get(type) || []) fn(event);
      },
      click() { this.dispatch('click', {}); },
      focus() {},
      remove() {},
      select() {},
    };
    return el;
  }

  const SIDEBAR_IDS = [
    'appRoot', 'langQuickBtn', 'themeQuickBtn', 'pickLocalBtn', 'settingsBtn', 'fileInput',
    'setupBanner', 'goSetupBtn', 'emptyStage', 'emptyPickBtn', 'photoBlock', 'photoZoomBtn',
    'previewImg', 'sourcePill', 'sizeText', 'ratioPill', 'clearPhotoBtn', 'smallImageBanner',
    'smallImageText', 'infoBanner', 'infoBannerText', 'modelSelect', 'focusSelect',
    'reanalyzeBtn', 'loadingCard', 'loadingText', 'cancelBtn', 'errorCard', 'errorTitle',
    'errorMsg', 'errorAttemptsBox', 'errorAttemptsList', 'retryBtn', 'errorSettingsBtn',
    'outputCard', 'tabPrompt', 'tabJson', 'resetEditBtn', 'partialNotice', 'panelPrompt',
    'panelJson', 'promptEditor', 'jsonSyncNote', 'jsonViewer', 'uncertainBox',
    'uncertainSummary', 'uncertainList', 'copyBtn', 'metaLine', 'dropOverlay', 'lightbox',
    'lightboxImg', 'lightboxClose',
  ];

  function createDocumentInstance() {
    const byId = new Map();
    for (const id of SIDEBAR_IDS) {
      byId.set(id, makeElement('div', id));
    }
    const docEvents = new Map();
    const documentElement = { dataset: {}, style: {}, lang: 'en' };
    return {
      title: '',
      documentElement,
      body: makeElement('body'),
      getElementById(id) { return byId.get(id) || null; },
      querySelectorAll() { return []; },
      createElement(tag) { return makeElement(tag); },
      addEventListener(type, fn) {
        if (!docEvents.has(type)) docEvents.set(type, []);
        docEvents.get(type).push(fn);
      },
    };
  }

  const localStore = new Map();
  const fakeLocalStorage = {
    getItem(k) { return localStore.has(k) ? localStore.get(k) : null; },
    setItem(k, v) { localStore.set(k, String(v)); },
    removeItem(k) { localStore.delete(k); },
  };

  let blobUrlSeq = 0;
  const revokedUrls = [];

  return {
    fakeChrome,
    localMap,
    sessionMap,
    writeCounts,
    fakeLocalStorage,
    revokedUrls,
    createWindow(prefersDark = false) {
      const winEvents = new Map();
      return {
        matchMedia() {
          return {
            matches: prefersDark,
            addEventListener() {},
            removeEventListener() {},
          };
        },
        addEventListener(type, fn) {
          if (!winEvents.has(type)) winEvents.set(type, []);
          winEvents.get(type).push(fn);
        },
        triggerPageHide() {
          for (const fn of winEvents.get('pagehide') || []) fn({});
        },
      };
    },
    createDocumentInstance,
    installGlobals(doc, win) {
      const saved = {
        chrome: globalThis.chrome,
        document: globalThis.document,
        window: globalThis.window,
        localStorage: globalThis.localStorage,
        createObjectURL: URL.createObjectURL,
        revokeObjectURL: URL.revokeObjectURL,
      };
      globalThis.chrome = fakeChrome;
      globalThis.document = doc;
      globalThis.window = win;
      globalThis.localStorage = fakeLocalStorage;
      URL.createObjectURL = () => `blob:mock-${++blobUrlSeq}`;
      URL.revokeObjectURL = u => revokedUrls.push(u);
      return () => {
        globalThis.chrome = saved.chrome;
        globalThis.document = saved.document;
        globalThis.window = saved.window;
        globalThis.localStorage = saved.localStorage;
        URL.createObjectURL = saved.createObjectURL;
        URL.revokeObjectURL = saved.revokeObjectURL;
      };
    },
  };
}

function makeFakePrepared(overrides = {}) {
  return {
    previewBlob: new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' }),
    imageBase64: TEST_IMAGE_PNG_BASE64,
    mime: 'image/png',
    srcWidth: 600,
    srcHeight: 600,
    sentWidth: 600,
    sentHeight: 600,
    resized: false,
    passthrough: true,
    isSmallImage: false,
    exactRatio: '1:1',
    nearestRatio: '1:1',
    ...overrides,
  };
}

test('sidepanel full close-and-reopen restore flow preserves image, edits, tab, and avoids rewriting image on edits', async () => {
  const h = createDomAndChromeHarness();
  const doc1 = h.createDocumentInstance();
  const win1 = h.createWindow(false);
  const restoreGlobals1 = h.installGlobals(doc1, win1);

  try {
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon'] },
      outputLanguage: 'en',
      theme: 'dark',
      uiLanguage: 'zh',
    });

    const app1 = await createSidepanelApp({
      preprocessImageBlob: async () => makeFakePrepared(),
      analyzeImage: async () => ({
        json: sampleJson,
        prompt: sampleJson.prompt,
        language: 'en',
        partial: false,
        repaired: false,
        validationErrors: [],
        usage: { inputTokens: 1200, outputTokens: 400, totalTokens: 1600 },
        model: 'gemini-4-carbon',
        ms: 4200,
      }),
    });

    // Run an analysis in session 1
    await app1.processLocalBlob(new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' }), '本地图');
    // Allow async persistFullRecord microtasks to finish
    await new Promise(r => setTimeout(r, 20));

    assert.equal(app1.els.outputCard.hidden, false);
    assert.equal(app1.els.photoBlock.hidden, false);
    assert.equal(h.writeCounts.image, 1);

    // Edit prompt & switch to JSON tab -> MUST NOT rewrite image key!
    app1.els.promptEditor.value = 'Custom edited bouquet prompt';
    app1.els.promptEditor.dispatch('input', {});
    app1.setActiveTab('json', true);
    await new Promise(r => setTimeout(r, 360));
    assert.equal(h.writeCounts.image, 1, 'Editing prompt and switching tabs must never rewrite cached image');
    assert.ok(h.writeCounts.text >= 2);

    // Simulate closing the sidepanel
    win1.triggerPageHide();
    restoreGlobals1();

    // Simulate reopening a fresh sidepanel instance
    const doc2 = h.createDocumentInstance();
    const win2 = h.createWindow(false);
    const restoreGlobals2 = h.installGlobals(doc2, win2);
    try {
      const app2 = await createSidepanelApp();
      assert.equal(doc2.documentElement.dataset.theme, 'dark');
      assert.equal(app2.els.emptyStage.hidden, true);
      assert.equal(app2.els.photoBlock.hidden, false);
      assert.ok(app2.els.previewImg.src.startsWith('blob:mock-'));
      assert.equal(app2.els.sizeText.textContent, '600×600');
      assert.equal(app2.els.ratioPill.textContent, '1:1');
      assert.equal(app2.els.promptEditor.value, 'Custom edited bouquet prompt');
      assert.equal(app2.els.resetEditBtn.hidden, false);
      assert.equal(app2.els.panelJson.hidden, false, 'Active JSON tab should be restored');
      assert.ok(app2.els.jsonViewer.textContent.includes('Custom edited bouquet prompt'));
      assert.equal(app2.els.copyBtn.disabled, false);
      assert.equal(app2.els.reanalyzeBtn.disabled, false);

      // Toggling EN -> ZH shows language mismatch banner and highlights Reanalyze button
      app2.els.langQuickBtn.click();
      await new Promise(r => setTimeout(r, 20));
      assert.equal(app2.els.langQuickBtn.textContent, '中文');
      assert.equal(app2.els.infoBanner.hidden, false);
      assert.ok(app2.els.infoBannerText.textContent.includes('重新分析'));
      assert.equal(app2.els.reanalyzeBtn.classList.contains('is-attention'), true);

      // Toggling back to EN clears the mismatch hint & highlight
      app2.els.langQuickBtn.click();
      await new Promise(r => setTimeout(r, 20));
      assert.equal(app2.els.infoBanner.hidden, true);
      assert.equal(app2.els.reanalyzeBtn.classList.contains('is-attention'), false);

      app2.destroy();
    } finally {
      restoreGlobals2();
    }
  } finally {
    // ensure cleanup if session 1 threw early
    if (globalThis.document === doc1) restoreGlobals1();
  }
});

test('mis-clicked right-click and failed acquisition preserve previous cached result', async () => {
  const h = createDomAndChromeHarness();
  const doc = h.createDocumentInstance();
  const win = h.createWindow(false);
  const restoreGlobals = h.installGlobals(doc, win);

  try {
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon'] },
      outputLanguage: 'en',
      theme: 'light',
      uiLanguage: 'zh',
    });
    await saveLastRecord(
      {
        version: 2,
        savedAt: Date.now(),
        preparedMeta: {
          mime: 'image/png', srcWidth: 600, srcHeight: 600, sentWidth: 600, sentHeight: 600,
          resized: false, passthrough: true, isSmallImage: false, exactRatio: '1:1', nearestRatio: '1:1',
          sourceMethod: 'original', sourceLabel: '原图', pageHint: '',
        },
        result: { json: sampleJson, prompt: sampleJson.prompt, language: 'en', partial: false, usage: { totalTokens: 1000 }, model: 'gemini-4-carbon', ms: 3000 },
        editedPrompt: sampleJson.prompt,
        promptModified: false,
        activeTab: 'prompt',
        focus: 'auto',
        modelRef: 'gemini:gemini-4-carbon',
        language: 'en',
      },
      { imageBase64: TEST_IMAGE_PNG_BASE64, mime: 'image/png' }
    );

    // Simulate stray right-click on non-image area while reopening sidepanel
    await putPendingTask({ taskId: 'miss-1', found: false, errorHint: '未找到图片' });
    const app = await createSidepanelApp({
      acquireTaskImage: async () => {
        throw new Error('网络断开无法获取图片');
      },
    });

    // Previous result MUST remain visible and cached record intact
    assert.equal(app.els.outputCard.hidden, false);
    assert.equal(app.els.promptEditor.value, sampleJson.prompt);
    assert.equal(app.els.infoBanner.hidden, false);
    assert.ok(app.els.infoBannerText.textContent.includes('已保留上一次反推结果'));
    assert.ok((await loadLastRecord())?.result?.prompt === sampleJson.prompt);

    // Failed new acquisition MUST NOT wipe previous cached record in storage
    await app.processContextTask({ taskId: 'fail-1', found: true, urls: ['https://example.com/a.jpg'] });
    assert.equal(app.els.errorCard.hidden, false);
    assert.equal((await loadLastRecord())?.result?.prompt, sampleJson.prompt);

    app.destroy();
  } finally {
    setUiLanguage('auto');
    restoreGlobals();
  }
});

test('degraded cache without image shows clear notice on restore, and clearAllCache resets open sidepanel', async () => {
  const h = createDomAndChromeHarness();
  const doc = h.createDocumentInstance();
  const win = h.createWindow(false);
  const restoreGlobals = h.installGlobals(doc, win);

  try {
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon'] },
      outputLanguage: 'zh',
      theme: 'light',
      uiLanguage: 'zh',
    });
    // Store a record where the image was omitted due to quota
    await saveLastRecord(
      {
        version: 2,
        savedAt: Date.now(),
        preparedMeta: {
          mime: 'image/png', srcWidth: 3000, srcHeight: 3000, sentWidth: 2236, sentHeight: 2236,
          resized: true, passthrough: false, isSmallImage: false, exactRatio: '1:1', nearestRatio: '1:1',
          sourceMethod: 'original', sourceLabel: '原图', pageHint: '',
        },
        result: { json: sampleJsonZh, prompt: sampleJsonZh.prompt, language: 'zh', partial: false, usage: { totalTokens: 2000 }, model: 'gemini-4-carbon', ms: 5000 },
        editedPrompt: sampleJsonZh.prompt,
        promptModified: false,
        activeTab: 'prompt',
        focus: 'auto',
        modelRef: 'gemini:gemini-4-carbon',
        language: 'zh',
        imageOmittedReason: '图片体积过大未缓存，已保留提示词与 JSON；如需重新分析请重新选图。',
      },
      null
    );

    const app = await createSidepanelApp();
    assert.equal(app.els.photoBlock.hidden, true);
    assert.equal(app.els.outputCard.hidden, false);
    assert.equal(app.els.reanalyzeBtn.disabled, true);
    assert.equal(app.els.copyBtn.disabled, false);
    assert.equal(app.els.infoBanner.hidden, false);
    assert.ok(app.els.infoBannerText.textContent.includes('未缓存'));

    // Clearing all cache from Settings page resets the open sidepanel immediately
    await clearAllCache();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(app.els.outputCard.hidden, true);
    assert.equal(app.els.emptyStage.hidden, false);
    assert.equal(app.els.copyBtn.disabled, true);
    assert.ok(app.els.metaLine.textContent.includes('500 万像素'));

    app.destroy();
  } finally {
    setUiLanguage('auto');
    restoreGlobals();
  }
});

test('theme-preload.js synchronously applies dark or system theme before first paint', () => {
  const preloadSrc = fs.readFileSync(path.join(extRoot, 'src', 'shared', 'theme-preload.js'), 'utf8');

  const runPreload = (storedMode, prefersDark) => {
    const documentElement = { dataset: {}, style: {} };
    const ctx = {
      localStorage: { getItem: k => (k === THEME_PRELOAD_LOCAL_KEY ? storedMode : null) },
      window: { matchMedia: () => ({ matches: prefersDark }) },
      document: { documentElement },
    };
    vm.runInNewContext(preloadSrc, ctx);
    return documentElement;
  };

  assert.equal(runPreload(null, true).dataset.theme, 'light');
  assert.equal(runPreload('dark', false).dataset.theme, 'dark');
  assert.equal(runPreload('system', true).dataset.theme, 'dark');
  assert.equal(runPreload('system', false).dataset.theme, 'light');
});

test('sidepanel clears stale preview on invalid local file, hides dead retry button, recovers emptyStage on cancel, and syncs defaults from options', async () => {
  const h = createDomAndChromeHarness();
  const doc = h.createDocumentInstance();
  const win = h.createWindow(false);
  const restoreGlobals = h.installGlobals(doc, win);

  try {
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon', 'gemini-3.8-flash'] },
      defaultModelRef: 'gemini:gemini-4-carbon',
      defaultFocus: 'auto',
      outputLanguage: 'en',
      theme: 'light',
      uiLanguage: 'zh',
    });

    let shouldFailPreprocess = false;
    const app = await createSidepanelApp({
      preprocessImageBlob: async () => {
        if (shouldFailPreprocess) throw new Error('暂不支持 HEIC / HEIF 格式');
        return makeFakePrepared();
      },
      acquireTaskImage: async (_task, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
      analyzeImage: async () => ({
        json: sampleJson,
        prompt: sampleJson.prompt,
        language: 'en',
        partial: false,
        repaired: false,
        validationErrors: [],
        usage: { totalTokens: 500 },
        model: 'gemini-4-carbon',
        ms: 1200,
      }),
    });

    // 1. Analyze valid local photo
    await app.processLocalBlob(new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' }), '本地图');
    assert.equal(app.els.photoBlock.hidden, false);

    // 2. Drop invalid file -> old preview must be cleared and dead retryBtn hidden
    shouldFailPreprocess = true;
    await app.processLocalBlob(new Blob([Uint8Array.from([4, 5, 6])], { type: 'image/heic' }), '拖入图片');
    assert.equal(app.els.photoBlock.hidden, true);
    assert.equal(app.els.errorCard.hidden, false);
    assert.equal(app.els.retryBtn.hidden, true);
    assert.equal(app.els.emptyStage.hidden, false);

    // 3. Cancel in-flight acquisition from empty state -> emptyStage must recover
    const pendingFetch = app.processContextTask({ taskId: 'slow-1', found: true, urls: ['https://example.com/slow.jpg'] });
    assert.equal(app.els.emptyStage.hidden, true);
    app.els.cancelBtn.click();
    await pendingFetch;
    assert.equal(app.els.loadingCard.hidden, true);
    assert.equal(app.els.emptyStage.hidden, false);

    // 4. Changing defaultModelRef & defaultFocus in settings syncs to open sidepanel
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon', 'gemini-3.8-flash'] },
      defaultModelRef: 'gemini:gemini-3.8-flash',
      defaultFocus: 'product',
      outputLanguage: 'en',
      theme: 'light',
    });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(app.els.modelSelect.value, 'gemini:gemini-3.8-flash');
    assert.equal(app.els.focusSelect.value, 'product');

    app.destroy();
  } finally {
    setUiLanguage('auto');
    restoreGlobals();
  }
});

test('sidepanel renders full English UI with zero Chinese leakage and live-switches when uiLanguage changes', async () => {
  const h = createDomAndChromeHarness();
  const doc = h.createDocumentInstance();
  const win = h.createWindow(false);
  const restoreGlobals = h.installGlobals(doc, win);

  try {
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon'] },
      outputLanguage: 'en',
      theme: 'light',
      uiLanguage: 'en',
    });

    const app = await createSidepanelApp({
      preprocessImageBlob: async () => makeFakePrepared(),
      analyzeImage: async () => ({
        json: sampleJson,
        prompt: sampleJson.prompt,
        language: 'en',
        partial: false,
        repaired: false,
        validationErrors: [],
        usage: { inputTokens: 800, outputTokens: 200, totalTokens: 1000 },
        model: 'gemini-4-carbon',
        ms: 2500,
      }),
    });

    // Empty state in English
    assert.equal(doc.title, 'Prompt Lens');
    assert.equal(doc.documentElement.lang, 'en');
    assert.equal(app.els.copyBtn.textContent, 'Copy Prompt');
    assert.equal(app.els.reanalyzeBtn.textContent, 'Analyze');
    assert.equal(app.els.metaLine.textContent, 'Up to 5 MP per image · Keeps latest record locally');
    assert.equal(/[\u4e00-\u9fa5]/.test(app.els.metaLine.textContent), false);

    // Run local analysis in English
    await app.processLocalBlob(new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' }), 'sourceLocal');
    await new Promise(r => setTimeout(r, 20));

    assert.equal(app.els.sourcePill.textContent, 'Local');
    assert.equal(app.els.reanalyzeBtn.textContent, 'Re-run');
    assert.equal(app.els.copyBtn.textContent, 'Copy Prompt');
    assert.ok(app.els.metaLine.textContent.includes('2.5s'));
    assert.equal(/[\u4e00-\u9fa5]/.test(app.els.metaLine.textContent), false);

    // Toggle output language EN -> ZH while UI stays English: banner must be English!
    app.els.langQuickBtn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(app.els.infoBanner.hidden, false);
    assert.equal(
      app.els.infoBannerText.textContent,
      'Switched output to Chinese. Click "Re-run" to regenerate in Chinese.'
    );
    assert.equal(/[\u4e00-\u9fa5]/.test(app.els.infoBannerText.textContent), false);

    // Live-switch UI language from Settings (en -> zh) updates open sidepanel instantly
    await saveSettings({
      gemini: { apiKey: 'AIzaTestKey', models: ['gemini-4-carbon'] },
      outputLanguage: 'zh',
      theme: 'light',
      uiLanguage: 'zh',
    });
    await new Promise(r => setTimeout(r, 20));

    assert.equal(doc.title, '词镜 · Prompt Lens');
    assert.equal(doc.documentElement.lang, 'zh-CN');
    assert.equal(app.els.sourcePill.textContent, '本地图');
    assert.equal(app.els.reanalyzeBtn.textContent, '重新分析');
    assert.equal(app.els.copyBtn.textContent, '复制生图提示词');
    assert.ok(app.els.infoBannerText.textContent.includes('重新分析'));

    app.destroy();
  } finally {
    setUiLanguage('auto');
    restoreGlobals();
  }
});
