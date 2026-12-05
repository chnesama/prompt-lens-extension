import {
  FOCUS_OPTIONS,
  PENDING_TASK_KEY,
  SETTINGS_STORAGE_KEY,
  LAST_RECORD_STORAGE_KEY,
} from '../shared/constants.js';
import {
  loadSettings,
  patchSettings,
  listConfiguredModelChoices,
  consumePendingTask,
  saveLastRecord,
  updateLastRecordUiState,
  loadLastRecord,
  clearLastRecord,
} from '../shared/storage.js';
import { createThemeController } from '../shared/theme.js';
import { buildUserMessage } from '../shared/ratio.js';
import { buildCopyableJson } from '../shared/validate.js';
import { analyzeImage } from '../providers/index.js';
import { acquireTaskImage } from './acquire.js';
import { preprocessImageBlob, createCompressedPreviewBase64 } from './preprocess.js';

const DEFAULT_META_LINE = '单图上限 500 万像素 · 保留最近一次记录';
const THEME_CYCLE = ['light', 'dark', 'system'];
const THEME_META = {
  light: {
    title: '当前：浅色模式（点击切换为深色）',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>',
  },
  dark: {
    title: '当前：深色模式（点击切换为跟随系统）',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  },
  system: {
    title: '当前：跟随系统外观（点击切换为浅色）',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>',
  },
};

export function base64ToBlob(base64, mime = 'image/jpeg') {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function createSidepanelApp(deps = {}) {
  const $ = id => document.getElementById(id);

  const els = {
    langQuickBtn: $('langQuickBtn'),
    themeQuickBtn: $('themeQuickBtn'),
    pickLocalBtn: $('pickLocalBtn'),
    settingsBtn: $('settingsBtn'),
    fileInput: $('fileInput'),
    setupBanner: $('setupBanner'),
    goSetupBtn: $('goSetupBtn'),
    emptyStage: $('emptyStage'),
    emptyPickBtn: $('emptyPickBtn'),
    photoBlock: $('photoBlock'),
    photoZoomBtn: $('photoZoomBtn'),
    previewImg: $('previewImg'),
    sourcePill: $('sourcePill'),
    sizeText: $('sizeText'),
    ratioPill: $('ratioPill'),
    clearPhotoBtn: $('clearPhotoBtn'),
    smallImageBanner: $('smallImageBanner'),
    smallImageText: $('smallImageText'),
    infoBanner: $('infoBanner'),
    infoBannerText: $('infoBannerText'),
    modelSelect: $('modelSelect'),
    focusSelect: $('focusSelect'),
    reanalyzeBtn: $('reanalyzeBtn'),
    loadingCard: $('loadingCard'),
    loadingText: $('loadingText'),
    cancelBtn: $('cancelBtn'),
    errorCard: $('errorCard'),
    errorTitle: $('errorTitle'),
    errorMsg: $('errorMsg'),
    errorAttemptsBox: $('errorAttemptsBox'),
    errorAttemptsList: $('errorAttemptsList'),
    retryBtn: $('retryBtn'),
    errorSettingsBtn: $('errorSettingsBtn'),
    outputCard: $('outputCard'),
    tabPrompt: $('tabPrompt'),
    tabJson: $('tabJson'),
    resetEditBtn: $('resetEditBtn'),
    partialNotice: $('partialNotice'),
    panelPrompt: $('panelPrompt'),
    panelJson: $('panelJson'),
    promptEditor: $('promptEditor'),
    jsonSyncNote: $('jsonSyncNote'),
    jsonViewer: $('jsonViewer'),
    uncertainBox: $('uncertainBox'),
    uncertainSummary: $('uncertainSummary'),
    uncertainList: $('uncertainList'),
    copyBtn: $('copyBtn'),
    metaLine: $('metaLine'),
    dropOverlay: $('dropOverlay'),
    lightbox: $('lightbox'),
    lightboxImg: $('lightboxImg'),
    lightboxClose: $('lightboxClose'),
  };

  const runAnalyze = deps.analyzeImage || analyzeImage;
  const runAcquire = deps.acquireTaskImage || acquireTaskImage;
  const runPreprocess = deps.preprocessImageBlob || preprocessImageBlob;

  const state = {
    settings: null,
    themeController: null,
    choices: [],
    activeTab: 'prompt',
    requestId: 0,
    abortController: null,
    previewUrl: null,
    prepared: null,
    lastRawTask: null,
    result: null,
    promptModified: false,
    cacheNoticeText: '',
    ephemeralNoticeText: '',
    copyResetTimer: null,
    saveEditTimer: null,
    storageListener: null,
  };

  function openOptionsPage() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else if (typeof window !== 'undefined' && window.open) {
      window.open('../options/options.html', '_blank');
    }
  }

  function revokePreviewUrl() {
    if (state.previewUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = null;
    }
  }

  function abortInFlight() {
    if (state.abortController) {
      state.abortController.abort();
      state.abortController = null;
    }
  }

  function clearCopyTimer() {
    if (state.copyResetTimer) {
      clearTimeout(state.copyResetTimer);
      state.copyResetTimer = null;
    }
  }

  function clearSaveEditTimer() {
    if (state.saveEditTimer) {
      clearTimeout(state.saveEditTimer);
      state.saveEditTimer = null;
    }
  }

  function getDefaultCopyLabel() {
    return state.activeTab === 'prompt' ? '复制生图提示词' : '复制完整 JSON';
  }

  function getSelectedChoice() {
    const ref = els.modelSelect.value;
    return state.choices.find(c => c.ref === ref) || null;
  }

  function refreshInfoBanner() {
    const currentLang = state.settings?.outputLanguage === 'zh' ? 'zh' : 'en';
    const resultLang = state.result?.language === 'zh' ? 'zh' : 'en';
    const langMismatch = Boolean(state.result && currentLang !== resultLang);
    const canReanalyze = Boolean(state.prepared?.imageBase64) && state.choices.length > 0 && !state.abortController;

    els.reanalyzeBtn.classList.toggle('is-attention', langMismatch && canReanalyze);

    let msg = '';
    if (state.ephemeralNoticeText) {
      msg = state.ephemeralNoticeText;
    } else if (langMismatch) {
      const targetName = currentLang === 'zh' ? '中文' : '英文';
      msg = canReanalyze
        ? `已切换为${targetName}输出，点击「重新分析」即可按${targetName}重新生成。`
        : `已切换为${targetName}输出，下次反推将使用${targetName}。`;
    } else if (state.cacheNoticeText) {
      msg = state.cacheNoticeText;
    }

    if (msg) {
      els.infoBannerText.textContent = msg;
      els.infoBanner.hidden = false;
    } else {
      els.infoBannerText.textContent = '';
      els.infoBanner.hidden = true;
    }
  }

  function renderLangButton() {
    const lang = state.settings?.outputLanguage === 'zh' ? 'zh' : 'en';
    els.langQuickBtn.textContent = lang === 'zh' ? '中文' : 'EN';
    els.langQuickBtn.title =
      lang === 'zh'
        ? '当前反推语言：中文（点击切换为英文）'
        : '当前反推语言：英文（点击切换为中文）';
    refreshInfoBanner();
  }

  function renderThemeButton() {
    const mode = state.settings?.theme || 'light';
    const meta = THEME_META[mode] || THEME_META.light;
    els.themeQuickBtn.innerHTML = meta.icon;
    els.themeQuickBtn.title = meta.title;
    els.themeQuickBtn.setAttribute('aria-label', meta.title);
  }

  function populateFocusOptions(selected) {
    els.focusSelect.innerHTML = '';
    for (const opt of FOCUS_OPTIONS) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      els.focusSelect.appendChild(el);
    }
    els.focusSelect.value = selected || 'auto';
  }

  function populateModelChoices({ preferDefault = false } = {}) {
    const prevValue = els.modelSelect.value;
    state.choices = listConfiguredModelChoices(state.settings);
    els.modelSelect.innerHTML = '';

    if (state.choices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '请先配置 API 密钥';
      els.modelSelect.appendChild(opt);
      els.modelSelect.disabled = true;
      els.setupBanner.hidden = false;
      updateReanalyzeState();
      return;
    }

    els.setupBanner.hidden = true;
    els.modelSelect.disabled = false;

    const groups = new Map();
    for (const ch of state.choices) {
      if (!groups.has(ch.providerLabel)) groups.set(ch.providerLabel, []);
      groups.get(ch.providerLabel).push(ch);
    }

    for (const [label, items] of groups.entries()) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = label;
      for (const item of items) {
        const opt = document.createElement('option');
        opt.value = item.ref;
        opt.textContent = item.displayLabel;
        optgroup.appendChild(opt);
      }
      els.modelSelect.appendChild(optgroup);
    }

    const defaultValid =
      state.settings.defaultModelRef &&
      state.choices.some(c => c.ref === state.settings.defaultModelRef)
        ? state.settings.defaultModelRef
        : '';
    const prevValid =
      prevValue && state.choices.some(c => c.ref === prevValue) ? prevValue : '';
    const desired = preferDefault
      ? defaultValid || prevValid || state.choices[0].ref
      : prevValid || defaultValid || state.choices[0].ref;

    els.modelSelect.value = desired;
    updateReanalyzeState();
  }

  function updateReanalyzeState() {
    const busy = Boolean(state.abortController);
    const hasImageData = Boolean(state.prepared?.imageBase64);
    els.reanalyzeBtn.disabled = busy || !hasImageData || state.choices.length === 0;
    els.reanalyzeBtn.textContent = state.result ? '重新分析' : '分析';
    refreshInfoBanner();
  }

  /**
   * Persist completed analysis (text + image written once under separate keys).
   */
  async function persistFullRecord() {
    if (!state.result) return;
    const preparedMeta = state.prepared
      ? {
          mime: state.prepared.mime,
          srcWidth: state.prepared.srcWidth,
          srcHeight: state.prepared.srcHeight,
          sentWidth: state.prepared.sentWidth,
          sentHeight: state.prepared.sentHeight,
          resized: Boolean(state.prepared.resized),
          passthrough: Boolean(state.prepared.passthrough),
          isSmallImage: Boolean(state.prepared.isSmallImage),
          exactRatio: state.prepared.exactRatio,
          nearestRatio: state.prepared.nearestRatio,
          sourceMethod: state.prepared.sourceMethod,
          sourceLabel: state.prepared.sourceLabel,
          pageHint: state.prepared.pageHint || '',
        }
      : null;

    const imagePayload = state.prepared?.imageBase64
      ? { imageBase64: state.prepared.imageBase64, mime: state.prepared.mime }
      : null;

    const fallbackBuilder = state.prepared?.previewBlob
      ? () => createCompressedPreviewBase64(state.prepared.previewBlob, 1024)
      : null;

    const textRecord = {
      version: 2,
      savedAt: Date.now(),
      preparedMeta,
      result: state.result,
      editedPrompt: els.promptEditor.value,
      promptModified: state.promptModified,
      activeTab: state.activeTab,
      focus: els.focusSelect.value || 'auto',
      modelRef: els.modelSelect.value || '',
      language: state.result.language || state.settings?.outputLanguage || 'en',
    };

    const saved = await saveLastRecord(textRecord, imagePayload, fallbackBuilder);
    if (saved?.imageOmittedReason) {
      state.cacheNoticeText = saved.imageOmittedReason;
      refreshInfoBanner();
    }
  }

  /**
   * Lightweight text-only UI state save (prompt edits / tab switch).
   * Never rewrites the cached image payload.
   */
  function persistUiStateOnly() {
    if (!state.result) return;
    void updateLastRecordUiState({
      editedPrompt: els.promptEditor.value,
      promptModified: state.promptModified,
      activeTab: state.activeTab,
    });
  }

  function schedulePersistEdit() {
    clearSaveEditTimer();
    state.saveEditTimer = setTimeout(() => {
      state.saveEditTimer = null;
      persistUiStateOnly();
    }, 300);
  }

  function setActiveTab(tab, persist = true) {
    state.activeTab = tab;
    const isPrompt = tab === 'prompt';
    els.tabPrompt.setAttribute('aria-selected', isPrompt ? 'true' : 'false');
    els.tabJson.setAttribute('aria-selected', isPrompt ? 'false' : 'true');
    els.tabPrompt.tabIndex = isPrompt ? 0 : -1;
    els.tabJson.tabIndex = isPrompt ? -1 : 0;
    els.panelPrompt.hidden = !isPrompt;
    els.panelJson.hidden = isPrompt;
    clearCopyTimer();
    els.copyBtn.textContent = getDefaultCopyLabel();
    if (!isPrompt) {
      renderJsonView();
    }
    if (persist && state.result) {
      persistUiStateOnly();
    }
  }

  function renderJsonView() {
    if (!state.result?.json) {
      els.jsonViewer.textContent = '';
      els.jsonSyncNote.hidden = true;
      return;
    }
    const edited = state.promptModified ? els.promptEditor.value : undefined;
    const copyable = buildCopyableJson(state.result.json, edited);
    els.jsonViewer.textContent = JSON.stringify(copyable, null, 2);
    els.jsonSyncNote.hidden = !state.promptModified;
  }

  function showLoading(message) {
    state.ephemeralNoticeText = '';
    els.loadingText.textContent = message || '正在分析…';
    els.loadingCard.hidden = false;
    els.errorCard.hidden = true;
    els.outputCard.hidden = true;
    els.uncertainBox.hidden = true;
    els.copyBtn.disabled = true;
    updateReanalyzeState();
  }

  function showError(message, { title = '分析失败', attempts = [], showSettings = false } = {}) {
    els.loadingCard.hidden = true;
    els.outputCard.hidden = true;
    els.uncertainBox.hidden = true;
    els.copyBtn.disabled = true;
    els.errorCard.hidden = false;
    els.errorTitle.textContent = title;
    els.errorMsg.textContent = message;
    els.retryBtn.hidden = !(state.prepared?.imageBase64 || state.lastRawTask);
    els.errorSettingsBtn.hidden = !showSettings;

    if (Array.isArray(attempts) && attempts.length > 0) {
      els.errorAttemptsList.innerHTML = '';
      for (const a of attempts) {
        const li = document.createElement('li');
        li.textContent = a;
        els.errorAttemptsList.appendChild(li);
      }
      els.errorAttemptsBox.hidden = false;
    } else {
      els.errorAttemptsBox.hidden = true;
    }
    updateReanalyzeState();
  }

  function renderResult(result, { editedPrompt, promptModified = false, shouldPersist = true } = {}) {
    state.result = result;
    state.promptModified = Boolean(promptModified);
    state.ephemeralNoticeText = '';
    if (shouldPersist) {
      state.cacheNoticeText = '';
    }

    els.loadingCard.hidden = true;
    els.errorCard.hidden = true;
    els.outputCard.hidden = false;

    els.promptEditor.value =
      state.promptModified && typeof editedPrompt === 'string' ? editedPrompt : result.prompt || '';
    els.resetEditBtn.hidden = !state.promptModified;

    if (result.partial) {
      els.partialNotice.textContent =
        '结构化字段不完整，但已提取出可用提示词；建议先核对内容或点击重新分析。';
      els.partialNotice.hidden = false;
    } else {
      els.partialNotice.hidden = true;
    }

    renderJsonView();

    const uncertain = Array.isArray(result.json?.uncertain)
      ? result.json.uncertain.filter(s => typeof s === 'string' && s.trim())
      : [];
    if (uncertain.length > 0) {
      els.uncertainSummary.textContent = `可能不准的地方（${uncertain.length}）`;
      els.uncertainList.innerHTML = '';
      for (const item of uncertain) {
        const li = document.createElement('li');
        li.textContent = item;
        els.uncertainList.appendChild(li);
      }
      els.uncertainBox.open = false;
      els.uncertainBox.hidden = false;
    } else {
      els.uncertainBox.hidden = true;
    }

    const sec = (result.ms / 1000).toFixed(1);
    const langTag = result.language === 'zh' ? '中文' : 'EN';
    const tokens = result.usage?.totalTokens
      ? ` · ${result.usage.totalTokens.toLocaleString()} tokens`
      : '';
    els.metaLine.textContent = `${result.model} · ${langTag} · ${sec} 秒${tokens}`;

    els.copyBtn.disabled = false;
    els.copyBtn.textContent = getDefaultCopyLabel();
    updateReanalyzeState();

    if (shouldPersist) {
      void persistFullRecord();
    }
  }

  function renderPreparedImage(prepared) {
    revokePreviewUrl();
    if (prepared?.previewBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      state.previewUrl = URL.createObjectURL(prepared.previewBlob);
      els.previewImg.src = state.previewUrl;
      els.lightboxImg.src = state.previewUrl;
      els.photoZoomBtn.hidden = false;
      els.photoBlock.hidden = false;
    } else {
      els.previewImg.removeAttribute('src');
      els.lightboxImg.removeAttribute('src');
      els.photoBlock.hidden = true;
    }

    els.emptyStage.hidden = true;

    els.sourcePill.textContent = prepared.sourceLabel || '原图';
    els.sourcePill.classList.toggle('is-screenshot', prepared.sourceMethod === 'screenshot');

    if (prepared.resized) {
      els.sizeText.textContent = `${prepared.srcWidth}×${prepared.srcHeight} → ${prepared.sentWidth}×${prepared.sentHeight}`;
    } else if (prepared.srcWidth && prepared.srcHeight) {
      els.sizeText.textContent = `${prepared.srcWidth}×${prepared.srcHeight}`;
    } else {
      els.sizeText.textContent = '';
    }

    if (prepared.nearestRatio) {
      els.ratioPill.textContent = prepared.nearestRatio;
      els.ratioPill.hidden = false;
    } else {
      els.ratioPill.hidden = true;
    }

    if (prepared.isSmallImage) {
      els.smallImageText.textContent = `图片较小（${prepared.srcWidth}×${prepared.srcHeight}），反推的细节可能有限，建议先在网页打开大图再反推。`;
      els.smallImageBanner.hidden = false;
    } else {
      els.smallImageBanner.hidden = true;
    }
  }

  function resetAllToEmpty({ clearCache = true } = {}) {
    state.requestId++;
    abortInFlight();
    clearCopyTimer();
    clearSaveEditTimer();
    revokePreviewUrl();
    state.prepared = null;
    state.lastRawTask = null;
    state.result = null;
    state.promptModified = false;
    state.cacheNoticeText = '';
    state.ephemeralNoticeText = '';

    if (clearCache) {
      void clearLastRecord();
    }

    els.previewImg.removeAttribute('src');
    els.lightboxImg.removeAttribute('src');
    els.photoBlock.hidden = true;
    els.smallImageBanner.hidden = true;
    els.loadingCard.hidden = true;
    els.errorCard.hidden = true;
    els.outputCard.hidden = true;
    els.uncertainBox.hidden = true;
    els.emptyStage.hidden = false;
    els.copyBtn.disabled = true;
    els.copyBtn.textContent = getDefaultCopyLabel();
    els.metaLine.textContent = DEFAULT_META_LINE;
    updateReanalyzeState();
  }

  function restoreLastRecord(record) {
    if (!record?.result) return false;

    if (record.focus && FOCUS_OPTIONS.some(o => o.value === record.focus)) {
      els.focusSelect.value = record.focus;
    }
    if (record.modelRef && state.choices.some(c => c.ref === record.modelRef)) {
      els.modelSelect.value = record.modelRef;
    }

    // Support both v2 (preparedMeta + separate imagePayload) and legacy v1 (inline prepared.imageBase64)
    const meta = record.preparedMeta || record.prepared || null;
    const imgData =
      record.imagePayload ||
      (record.prepared?.imageBase64
        ? { imageBase64: record.prepared.imageBase64, mime: record.prepared.mime, isPreviewOnly: false }
        : null);

    let previewBlob = null;
    if (imgData?.imageBase64) {
      try {
        previewBlob = base64ToBlob(imgData.imageBase64, imgData.mime || meta?.mime || 'image/jpeg');
      } catch {
        previewBlob = null;
      }
    }

    const canReanalyze = Boolean(imgData?.imageBase64 && !imgData.isPreviewOnly);

    if (meta) {
      state.prepared = {
        ...meta,
        imageBase64: canReanalyze ? imgData.imageBase64 : '',
        previewBlob,
      };
      renderPreparedImage(state.prepared);
    } else {
      state.prepared = null;
      els.emptyStage.hidden = true;
    }

    if (record.imageOmittedReason) {
      state.cacheNoticeText = record.imageOmittedReason;
    } else if (!canReanalyze) {
      state.cacheNoticeText = '图片过大未缓存，已保留提示词与 JSON；如需重新分析请重新选图。';
    } else {
      state.cacheNoticeText = '';
    }

    const nextTab = record.activeTab === 'json' ? 'json' : 'prompt';
    setActiveTab(nextTab, false);
    renderResult(record.result, {
      editedPrompt: record.editedPrompt,
      promptModified: Boolean(record.promptModified),
      shouldPersist: false,
    });
    return true;
  }

  async function runModelOnPrepared() {
    if (!state.prepared?.imageBase64) return;

    const choice = getSelectedChoice();
    if (!choice) {
      showError('请先在设置页配置至少一个视觉模型的 API 密钥。', {
        title: '尚未配置模型',
        showSettings: true,
      });
      return;
    }

    const reqId = ++state.requestId;
    abortInFlight();
    const controller = new AbortController();
    state.abortController = controller;
    state.result = null;
    clearCopyTimer();
    clearSaveEditTimer();

    const prepared = state.prepared;
    const focus = els.focusSelect.value || 'auto';
    const language = state.settings?.outputLanguage === 'zh' ? 'zh' : 'en';
    const { message: userMessage } = buildUserMessage({
      srcWidth: prepared.srcWidth,
      srcHeight: prepared.srcHeight,
      sentWidth: prepared.sentWidth,
      sentHeight: prepared.sentHeight,
      focus,
      resized: prepared.resized,
      region: false,
      screenshot: prepared.sourceMethod === 'screenshot',
      pageHint: prepared.pageHint || '',
      language,
    });

    showLoading(`正在调用 ${choice.displayLabel} 分析画面…`);

    try {
      const result = await runAnalyze({
        choice,
        imageBase64: prepared.imageBase64,
        mime: prepared.mime,
        userMessage,
        language,
        signal: controller.signal,
        onStage: (_stage, text) => {
          if (reqId === state.requestId) els.loadingText.textContent = text;
        },
      });

      if (reqId !== state.requestId) return;
      state.abortController = null;
      renderResult(result, { shouldPersist: true });
    } catch (err) {
      if (reqId !== state.requestId) return;
      state.abortController = null;
      if (err?.code === 'ABORTED' || err?.name === 'AbortError') {
        els.loadingCard.hidden = true;
        updateReanalyzeState();
        return;
      }
      showError(err?.message || '调用模型失败，请重试。', {
        title: '反推失败',
        showSettings: err?.code === 'AUTH_ERROR' || err?.code === 'NOT_FOUND',
      });
    }
  }

  function clearVisualPhotoPreview() {
    revokePreviewUrl();
    els.previewImg.removeAttribute('src');
    els.lightboxImg.removeAttribute('src');
    els.photoBlock.hidden = true;
    els.smallImageBanner.hidden = true;
  }

  async function processLocalBlob(blob, sourceLabel = '本地图') {
    const reqId = ++state.requestId;
    abortInFlight();
    state.lastRawTask = null;
    state.prepared = null;
    state.result = null;
    state.cacheNoticeText = '';
    state.ephemeralNoticeText = '';
    clearCopyTimer();
    clearSaveEditTimer();
    clearVisualPhotoPreview();
    els.emptyStage.hidden = true;

    showLoading('正在读取并预处理图片…');
    try {
      const processed = await runPreprocess(blob);
      if (reqId !== state.requestId) return;
      state.prepared = {
        ...processed,
        sourceMethod: 'local',
        sourceLabel,
        pageHint: '',
      };
      renderPreparedImage(state.prepared);
      await runModelOnPrepared();
    } catch (err) {
      if (reqId !== state.requestId) return;
      els.emptyStage.hidden = false;
      showError(err?.message || '无法读取这张图片。', { title: '图片读取失败' });
    }
  }

  async function processContextTask(task) {
    if (!task) return;

    // Non-destructive guard: if right-click missed any image, preserve existing result & cached record!
    if (!task.found) {
      if (state.result) {
        state.ephemeralNoticeText =
          '刚才右键位置未检测到图片，已保留上一次反推结果。也可直接拖入图片或按 ⌘V / Ctrl+V 粘贴截图。';
        refreshInfoBanner();
        return;
      }
      els.emptyStage.hidden = false;
      els.photoBlock.hidden = true;
      showError(
        task.errorHint || '未在右键位置找到图片，可直接拖入图片或粘贴截图。',
        { title: '未找到图片' }
      );
      return;
    }

    const reqId = ++state.requestId;
    abortInFlight();
    state.lastRawTask = task;
    state.prepared = null;
    state.result = null;
    state.cacheNoticeText = '';
    state.ephemeralNoticeText = '';
    clearCopyTimer();
    clearSaveEditTimer();
    clearVisualPhotoPreview();

    const controller = new AbortController();
    state.abortController = controller;
    els.emptyStage.hidden = true;
    showLoading('正在获取网页原图…');

    try {
      const acquired = await runAcquire(task, {
        signal: controller.signal,
        onStage: (_stage, text) => {
          if (reqId === state.requestId) els.loadingText.textContent = text;
        },
      });
      if (reqId !== state.requestId) return;

      els.loadingText.textContent = '正在校验图片尺寸…';
      const processed = await runPreprocess(acquired.blob);
      if (reqId !== state.requestId) return;

      state.abortController = null;
      state.prepared = {
        ...processed,
        sourceMethod: acquired.sourceMethod,
        sourceLabel: acquired.sourceLabel,
        pageHint: task.alt || '',
      };
      renderPreparedImage(state.prepared);
      await runModelOnPrepared();
    } catch (err) {
      if (reqId !== state.requestId) return;
      state.abortController = null;
      if (err?.name === 'AbortError') {
        els.loadingCard.hidden = true;
        if (!state.prepared && !state.result) els.emptyStage.hidden = false;
        updateReanalyzeState();
        return;
      }
      els.emptyStage.hidden = false;
      showError(err?.message || '无法获取这张网页图片。', {
        title: '取图失败',
        attempts: err?.attempts || [],
      });
    }
  }

  async function handleCopy() {
    if (!state.result) return;
    let textToCopy = '';
    if (state.activeTab === 'prompt') {
      textToCopy = els.promptEditor.value;
    } else {
      const edited = state.promptModified ? els.promptEditor.value : undefined;
      const copyable = buildCopyableJson(state.result.json, edited);
      textToCopy = JSON.stringify(copyable, null, 2);
    }
    if (!textToCopy.trim()) return;

    let ok = false;
    try {
      await navigator.clipboard.writeText(textToCopy);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }

    clearCopyTimer();
    els.copyBtn.textContent = ok
      ? state.activeTab === 'prompt'
        ? '已复制生图提示词 ✓'
        : '已复制完整 JSON ✓'
      : '复制失败，请手动全选复制';

    state.copyResetTimer = setTimeout(() => {
      els.copyBtn.textContent = getDefaultCopyLabel();
      state.copyResetTimer = null;
    }, 1800);
  }

  function bindEvents() {
    els.settingsBtn.addEventListener('click', openOptionsPage);
    els.goSetupBtn.addEventListener('click', openOptionsPage);
    els.errorSettingsBtn.addEventListener('click', openOptionsPage);

    // Quick toggle output language (EN <-> ZH), patch only outputLanguage
    els.langQuickBtn.addEventListener('click', () => {
      if (!state.settings) return;
      const nextLang = state.settings.outputLanguage === 'zh' ? 'en' : 'zh';
      state.settings.outputLanguage = nextLang;
      state.ephemeralNoticeText = '';
      renderLangButton();
      void patchSettings({ outputLanguage: nextLang });
    });

    // Quick cycle theme mode (light -> dark -> system), patch only theme
    els.themeQuickBtn.addEventListener('click', () => {
      if (!state.settings) return;
      const idx = THEME_CYCLE.indexOf(state.settings.theme || 'light');
      const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
      state.settings.theme = next;
      state.themeController?.setMode(next);
      renderThemeButton();
      void patchSettings({ theme: next });
    });

    els.pickLocalBtn.addEventListener('click', () => els.fileInput.click());
    els.emptyPickBtn.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', () => {
      const file = els.fileInput.files?.[0];
      els.fileInput.value = '';
      if (file) void processLocalBlob(file, '本地图');
    });

    els.clearPhotoBtn.addEventListener('click', () => resetAllToEmpty({ clearCache: true }));

    els.reanalyzeBtn.addEventListener('click', () => {
      if (state.prepared?.imageBase64) void runModelOnPrepared();
    });

    els.cancelBtn.addEventListener('click', () => {
      state.requestId++;
      abortInFlight();
      els.loadingCard.hidden = true;
      if (!state.prepared && !state.result) {
        els.emptyStage.hidden = false;
      }
      updateReanalyzeState();
    });

    els.retryBtn.addEventListener('click', () => {
      if (state.prepared?.imageBase64) {
        void runModelOnPrepared();
      } else if (state.lastRawTask) {
        void processContextTask(state.lastRawTask);
      }
    });

    els.modelSelect.addEventListener('change', () => {
      if (!state.settings) return;
      state.settings.defaultModelRef = els.modelSelect.value;
      void patchSettings({ defaultModelRef: els.modelSelect.value });
    });
    els.focusSelect.addEventListener('change', () => {
      if (!state.settings) return;
      state.settings.defaultFocus = els.focusSelect.value;
      void patchSettings({ defaultFocus: els.focusSelect.value });
    });

    els.tabPrompt.addEventListener('click', () => setActiveTab('prompt'));
    els.tabJson.addEventListener('click', () => setActiveTab('json'));
    const onTabKey = e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const next = state.activeTab === 'prompt' ? 'json' : 'prompt';
        setActiveTab(next);
        (next === 'prompt' ? els.tabPrompt : els.tabJson).focus();
      }
    };
    els.tabPrompt.addEventListener('keydown', onTabKey);
    els.tabJson.addEventListener('keydown', onTabKey);

    els.promptEditor.addEventListener('input', () => {
      if (!state.result) return;
      state.promptModified = els.promptEditor.value !== state.result.prompt;
      els.resetEditBtn.hidden = !state.promptModified;
      schedulePersistEdit();
    });
    els.resetEditBtn.addEventListener('click', () => {
      if (!state.result) return;
      els.promptEditor.value = state.result.prompt;
      state.promptModified = false;
      els.resetEditBtn.hidden = true;
      renderJsonView();
      persistUiStateOnly();
    });

    els.copyBtn.addEventListener('click', () => void handleCopy());

    els.photoZoomBtn.addEventListener('click', () => {
      if (state.previewUrl) els.lightbox.hidden = false;
    });
    els.lightboxClose.addEventListener('click', () => {
      els.lightbox.hidden = true;
    });
    els.lightbox.addEventListener('click', e => {
      if (e.target === els.lightbox) els.lightbox.hidden = true;
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !els.lightbox.hidden) {
        els.lightbox.hidden = true;
      }
    });

    let dragDepth = 0;
    document.addEventListener('dragenter', e => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        dragDepth++;
        els.dropOverlay.hidden = false;
      }
    });
    document.addEventListener('dragover', e => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    });
    document.addEventListener('dragleave', e => {
      if (dragDepth > 0) {
        dragDepth--;
        if (dragDepth === 0) els.dropOverlay.hidden = true;
      }
    });
    document.addEventListener('drop', e => {
      e.preventDefault();
      dragDepth = 0;
      els.dropOverlay.hidden = true;
      const file = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
      if (file) {
        void processLocalBlob(file, '拖入图片');
      }
    });

    document.addEventListener('paste', e => {
      const items = [...(e.clipboardData?.items || [])];
      const imageItem = items.find(it => it.type.startsWith('image/'));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      void processLocalBlob(file, '粘贴截图');
    });

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      state.storageListener = (changes, areaName) => {
        if (areaName === 'session' && changes[PENDING_TASK_KEY]?.newValue) {
          void consumePendingTask().then(task => {
            if (task) void processContextTask(task);
          });
        }
        if (areaName === 'local' && changes[SETTINGS_STORAGE_KEY]?.newValue) {
          const oldVal = changes[SETTINGS_STORAGE_KEY].oldValue;
          const newVal = changes[SETTINGS_STORAGE_KEY].newValue;
          const defaultModelChanged = oldVal?.defaultModelRef !== newVal?.defaultModelRef;
          const defaultFocusChanged = oldVal?.defaultFocus !== newVal?.defaultFocus;
          void loadSettings().then(s => {
            state.settings = s;
            state.themeController?.setMode(s.theme);
            renderThemeButton();
            renderLangButton();
            if (
              defaultFocusChanged &&
              s.defaultFocus &&
              FOCUS_OPTIONS.some(o => o.value === s.defaultFocus)
            ) {
              els.focusSelect.value = s.defaultFocus;
            }
            populateModelChoices({ preferDefault: defaultModelChanged });
          });
        }
        if (
          areaName === 'local' &&
          LAST_RECORD_STORAGE_KEY in changes &&
          !changes[LAST_RECORD_STORAGE_KEY].newValue &&
          !state.abortController &&
          state.result
        ) {
          resetAllToEmpty({ clearCache: false });
        }
      };
      chrome.storage.onChanged.addListener(state.storageListener);
    }

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pagehide', () => {
        destroy();
      });
    }
  }

  function destroy() {
    abortInFlight();
    clearCopyTimer();
    clearSaveEditTimer();
    revokePreviewUrl();
    state.themeController?.destroy();
    if (state.storageListener && typeof chrome !== 'undefined' && chrome.storage?.onChanged?.removeListener) {
      chrome.storage.onChanged.removeListener(state.storageListener);
      state.storageListener = null;
    }
  }

  state.settings = await loadSettings();
  state.themeController = createThemeController(state.settings.theme);
  renderThemeButton();
  renderLangButton();
  populateFocusOptions(state.settings.defaultFocus);
  populateModelChoices();
  bindEvents();

  // New context-menu task takes priority if it actually points to a target image;
  // otherwise restore last record first so a stray right-click never wipes previous results.
  const pending = await consumePendingTask();
  if (pending && pending.found) {
    await processContextTask(pending);
  } else {
    const lastRecord = await loadLastRecord();
    if (lastRecord) {
      restoreLastRecord(lastRecord);
    }
    if (pending && !pending.found) {
      await processContextTask(pending);
    }
  }

  return {
    state,
    els,
    processLocalBlob,
    processContextTask,
    runModelOnPrepared,
    restoreLastRecord,
    resetAllToEmpty,
    setActiveTab,
    persistUiStateOnly,
    destroy,
  };
}

// Auto-bootstrap when loaded in the Chrome sidepanel document (skipped in Node unit tests).
if (typeof document !== 'undefined' && document.getElementById?.('appRoot')) {
  void createSidepanelApp();
}
