import {
  FOCUS_OPTIONS,
  RELAY_CAPABILITY_MODES,
  LAST_RECORD_STORAGE_KEY,
  LAST_IMAGE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
} from '../shared/constants.js';
import {
  loadSettings,
  saveSettings,
  patchSettings,
  clearAllApiKeys,
  clearAllCache,
  getCacheSummary,
  listConfiguredModelChoices,
} from '../shared/storage.js';
import { createThemeController, normalizeThemeMode } from '../shared/theme.js';
import {
  normalizeUiLanguage,
  setUiLanguage,
  t,
  applyI18nToDocument,
} from '../shared/i18n.js';
import { testProviderConnection } from '../providers/index.js';

const $ = id => document.getElementById(id);

const els = {
  geminiKey: $('geminiKey'),
  geminiModels: $('geminiModels'),
  testGeminiBtn: $('testGeminiBtn'),
  geminiStatus: $('geminiStatus'),
  openaiKey: $('openaiKey'),
  openaiModels: $('openaiModels'),
  testOpenaiBtn: $('testOpenaiBtn'),
  openaiStatus: $('openaiStatus'),
  addRelayBtn: $('addRelayBtn'),
  relayList: $('relayList'),
  emptyRelayNote: $('emptyRelayNote'),
  relayTemplate: $('relayCardTemplate'),
  defaultModelSelect: $('defaultModelSelect'),
  defaultFocusSelect: $('defaultFocusSelect'),
  languageSegment: $('languageSegment'),
  themeSegment: $('themeSegment'),
  uiLangPicker: $('uiLangPicker'),
  uiLangTrigger: $('uiLangTrigger'),
  uiLangTriggerLabel: $('uiLangTriggerLabel'),
  uiLangMenu: $('uiLangMenu'),
  cacheInfo: $('cacheInfo'),
  clearCacheBtn: $('clearCacheBtn'),
  cacheStatus: $('cacheStatus'),
  clearKeysBtn: $('clearKeysBtn'),
  saveBtn: $('saveBtn'),
  saveMsg: $('saveMsg'),
};

let themeController = null;
let selectedLanguage = 'en';
let selectedTheme = 'light';
let selectedUiLanguage = 'auto';
let dirtyDefaultModel = false;
let dirtyDefaultFocus = false;
let saveToastTimer = null;

function showSaveToast(text) {
  if (saveToastTimer) clearTimeout(saveToastTimer);
  els.saveMsg.textContent = text;
  saveToastTimer = setTimeout(() => {
    if (els.saveMsg.textContent === text) els.saveMsg.textContent = '';
    saveToastTimer = null;
  }, 2200);
}

function parseModelsTextarea(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setStatus(el, kind, text) {
  el.className = `test-status is-${kind}`;
  el.textContent = text;
  el.hidden = false;
}

function applyLanguageSegment(lang) {
  selectedLanguage = lang === 'zh' ? 'zh' : 'en';
  for (const btn of els.languageSegment.querySelectorAll('.seg-btn')) {
    btn.setAttribute('aria-checked', btn.dataset.lang === selectedLanguage ? 'true' : 'false');
  }
}

function applyThemeSegment(mode) {
  selectedTheme = normalizeThemeMode(mode);
  for (const btn of els.themeSegment.querySelectorAll('.seg-btn')) {
    btn.setAttribute('aria-checked', btn.dataset.themeChoice === selectedTheme ? 'true' : 'false');
  }
  themeController?.setMode(selectedTheme);
}

function setUiLangMenuOpen(open) {
  if (!els.uiLangMenu || !els.uiLangTrigger) return;
  els.uiLangMenu.hidden = !open;
  els.uiLangTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function updateUiLangTriggerLabel() {
  if (!els.uiLangTriggerLabel) return;
  if (selectedUiLanguage === 'zh') {
    els.uiLangTriggerLabel.textContent = t('optUiLangZh');
  } else if (selectedUiLanguage === 'en') {
    els.uiLangTriggerLabel.textContent = t('optUiLangEn');
  } else {
    els.uiLangTriggerLabel.textContent = t('optUiLangAutoShort');
  }
}

function applyUiLangControl(mode) {
  selectedUiLanguage = normalizeUiLanguage(mode);
  setUiLanguage(selectedUiLanguage);
  if (els.uiLangMenu) {
    for (const btn of els.uiLangMenu.querySelectorAll('.ui-lang-option')) {
      btn.setAttribute('aria-checked', btn.dataset.uiLang === selectedUiLanguage ? 'true' : 'false');
    }
  }
  updateUiLangTriggerLabel();
}

function refreshFocusSelect(preferredFocus) {
  const current = preferredFocus !== undefined ? preferredFocus : els.defaultFocusSelect.value;
  els.defaultFocusSelect.innerHTML = '';
  for (const opt of FOCUS_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.labelKey ? t(opt.labelKey) : opt.label;
    els.defaultFocusSelect.appendChild(o);
  }
  els.defaultFocusSelect.value =
    current && FOCUS_OPTIONS.some(o => o.value === current) ? current : 'auto';
}

function refreshRelayDynamicLabels() {
  for (const item of els.relayList.querySelectorAll('.relay-item')) {
    const nameInput = item.querySelector('.relay-name');
    const titleEl = item.querySelector('.relay-item-title');
    if (titleEl && nameInput) {
      titleEl.textContent = nameInput.value.trim() || t('optRelayNewTitle');
    }
    const keyInput = item.querySelector('.relay-key');
    const toggleBtn = item.querySelector('.relay-toggle-key');
    if (keyInput && toggleBtn) {
      toggleBtn.textContent = keyInput.type === 'password' ? t('optShow') : t('optHide');
    }
    const capSelect = item.querySelector('.relay-capability');
    if (capSelect) {
      const capVal = capSelect.value || 'json_schema';
      capSelect.innerHTML = '';
      for (const mode of RELAY_CAPABILITY_MODES) {
        const opt = document.createElement('option');
        opt.value = mode.value;
        opt.textContent = mode.labelKey ? t(mode.labelKey) : mode.label;
        capSelect.appendChild(opt);
      }
      capSelect.value = capVal;
    }
  }
}

function refreshAllUiTranslations() {
  applyI18nToDocument(document);
  document.title = t('optionsTitle');
  updateUiLangTriggerLabel();
  for (const btn of document.querySelectorAll('.toggle-secret[data-target]')) {
    const input = $(btn.dataset.target);
    if (input) {
      btn.textContent = input.type === 'password' ? t('optShow') : t('optHide');
    }
  }
  refreshRelayDynamicLabels();
  refreshFocusSelect();
  refreshDefaultModelSelect();
  void refreshCacheInfo();
}

function collectSettingsFromForm() {
  const relays = [...els.relayList.querySelectorAll('.relay-item')].map(item => ({
    id: item.dataset.relayId,
    name: item.querySelector('.relay-name').value.trim() || t('optRelayDefaultName'),
    baseUrl: item.querySelector('.relay-url').value.trim(),
    apiKey: item.querySelector('.relay-key').value.trim(),
    models: parseModelsTextarea(item.querySelector('.relay-models').value),
    capability: item.querySelector('.relay-capability').value || 'json_schema',
  }));

  return {
    gemini: {
      apiKey: els.geminiKey.value.trim(),
      models: parseModelsTextarea(els.geminiModels.value),
    },
    openai: {
      apiKey: els.openaiKey.value.trim(),
      models: parseModelsTextarea(els.openaiModels.value),
    },
    relays,
    defaultModelRef: els.defaultModelSelect.value || '',
    defaultFocus: els.defaultFocusSelect.value || 'auto',
    outputLanguage: selectedLanguage,
    uiLanguage: selectedUiLanguage,
    theme: selectedTheme,
  };
}

function refreshDefaultModelSelect(preferredRef) {
  const draft = collectSettingsFromForm();
  const choices = listConfiguredModelChoices(draft);
  const current = preferredRef !== undefined ? preferredRef : els.defaultModelSelect.value;

  els.defaultModelSelect.innerHTML = '';
  if (choices.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = t('optNoModelOption');
    els.defaultModelSelect.appendChild(opt);
    return;
  }

  for (const ch of choices) {
    const opt = document.createElement('option');
    opt.value = ch.ref;
    opt.textContent =
      ch.providerType === 'relay'
        ? ch.displayLabel
        : `${ch.providerLabel} · ${ch.displayLabel}`;
    els.defaultModelSelect.appendChild(opt);
  }

  if (current && choices.some(c => c.ref === current)) {
    els.defaultModelSelect.value = current;
  } else {
    els.defaultModelSelect.value = choices[0].ref;
  }
}

async function refreshCacheInfo() {
  const summary = await getCacheSummary();
  if (!summary.hasRecord) {
    els.cacheInfo.textContent = t('optCacheEmpty');
    els.clearCacheBtn.disabled = true;
    return;
  }
  const sizeStr = formatBytes(summary.bytes);
  const modelPart = summary.model ? ` · ${summary.model}` : '';
  els.cacheInfo.textContent = t('optCachePresent', { size: sizeStr, model: modelPart });
  els.clearCacheBtn.disabled = false;
}

function updateEmptyRelayNote() {
  const count = els.relayList.querySelectorAll('.relay-item').length;
  els.emptyRelayNote.hidden = count > 0;
}

function createRelayItem(relay) {
  const frag = els.relayTemplate.content.cloneNode(true);
  const root = frag.querySelector('.relay-item');
  root.dataset.relayId = relay.id || crypto.randomUUID();

  const titleEl = root.querySelector('.relay-item-title');
  const nameInput = root.querySelector('.relay-name');
  const urlInput = root.querySelector('.relay-url');
  const keyInput = root.querySelector('.relay-key');
  const toggleBtn = root.querySelector('.relay-toggle-key');
  const capSelect = root.querySelector('.relay-capability');
  const modelsInput = root.querySelector('.relay-models');
  const testBtn = root.querySelector('.relay-test-btn');
  const removeBtn = root.querySelector('.relay-remove-btn');
  const httpWarnEl = root.querySelector('.relay-http-warn');
  const statusEl = root.querySelector('.relay-status');

  function updateHttpWarning() {
    if (!httpWarnEl) return;
    const raw = urlInput.value.trim();
    if (!raw) {
      httpWarnEl.hidden = true;
      return;
    }
    try {
      const parsed = new URL(raw);
      const isLocal =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1';
      httpWarnEl.hidden = !(parsed.protocol === 'http:' && !isLocal);
    } catch {
      httpWarnEl.hidden = true;
    }
  }

  for (const mode of RELAY_CAPABILITY_MODES) {
    const opt = document.createElement('option');
    opt.value = mode.value;
    opt.textContent = mode.labelKey ? t(mode.labelKey) : mode.label;
    capSelect.appendChild(opt);
  }

  applyI18nToDocument(root);
  nameInput.value = relay.name || '';
  urlInput.value = relay.baseUrl || '';
  keyInput.value = relay.apiKey || '';
  capSelect.value = relay.capability || 'json_schema';
  modelsInput.value = (relay.models || []).join('\n');
  titleEl.textContent = relay.name || t('optRelayNewTitle');
  updateHttpWarning();

  nameInput.addEventListener('input', () => {
    titleEl.textContent = nameInput.value.trim() || t('optRelayNewTitle');
    refreshDefaultModelSelect();
  });
  urlInput.addEventListener('input', () => {
    updateHttpWarning();
    refreshDefaultModelSelect();
  });
  keyInput.addEventListener('input', () => refreshDefaultModelSelect());
  modelsInput.addEventListener('input', () => refreshDefaultModelSelect());

  toggleBtn.addEventListener('click', () => {
    const show = keyInput.type === 'password';
    keyInput.type = show ? 'text' : 'password';
    toggleBtn.textContent = show ? t('optHide') : t('optShow');
  });

  removeBtn.addEventListener('click', () => {
    root.remove();
    updateEmptyRelayNote();
    refreshDefaultModelSelect();
  });

  testBtn.addEventListener('click', async () => {
    const models = parseModelsTextarea(modelsInput.value);
    const firstModel = models[0] || '';
    testBtn.disabled = true;
    setStatus(statusEl, 'loading', t('optTestingRelay', { model: firstModel || t('optModelFallback') }));
    try {
      const res = await testProviderConnection({
        providerType: 'relay',
        baseUrl: urlInput.value.trim(),
        apiKey: keyInput.value.trim(),
        model: firstModel,
        providerLabel: nameInput.value.trim() || t('providerRelayLabel'),
      });
      if (res.detectedCapability) {
        capSelect.value = res.detectedCapability;
        // Patch ONLY this relay's capability if already saved, without saving unrelated draft fields
        const saved = await loadSettings();
        const existingIdx = saved.relays.findIndex(r => r.id === root.dataset.relayId);
        if (existingIdx !== -1) {
          saved.relays[existingIdx] = {
            ...saved.relays[existingIdx],
            capability: res.detectedCapability,
          };
          await saveSettings(saved);
        }
      }
      setStatus(
        statusEl,
        'ok',
        t('optTestSuccessDetail', {
          detail: res.detail,
          model: res.model,
          sec: (res.ms / 1000).toFixed(1),
        })
      );
    } catch (err) {
      setStatus(statusEl, 'err', err?.message || t('optRelayTestFailed'));
    } finally {
      testBtn.disabled = false;
    }
  });

  els.relayList.appendChild(frag);
  updateEmptyRelayNote();
}

async function handleSave(showToast = true) {
  const settings = collectSettingsFromForm();
  const saved = await saveSettings(settings);
  els.geminiModels.value = saved.gemini.models.join('\n');
  els.openaiModels.value = saved.openai.models.join('\n');
  dirtyDefaultModel = false;
  dirtyDefaultFocus = false;
  refreshDefaultModelSelect(saved.defaultModelRef);

  if (showToast) {
    showSaveToast(t('optToastSaved'));
  }
}

function bindStaticEvents() {
  for (const btn of document.querySelectorAll('.toggle-secret[data-target]')) {
    btn.addEventListener('click', () => {
      const input = $(btn.dataset.target);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? t('optHide') : t('optShow');
    });
  }

  els.defaultModelSelect.addEventListener('change', () => {
    dirtyDefaultModel = true;
  });
  els.defaultFocusSelect.addEventListener('change', () => {
    dirtyDefaultFocus = true;
  });

  for (const btn of els.languageSegment.querySelectorAll('.seg-btn')) {
    btn.addEventListener('click', async () => {
      applyLanguageSegment(btn.dataset.lang);
      // Save ONLY outputLanguage so unsaved API key edits are never committed accidentally
      await patchSettings({ outputLanguage: selectedLanguage });
      showSaveToast(selectedLanguage === 'zh' ? t('optToastLangZh') : t('optToastLangEn'));
    });
  }

  for (const btn of els.themeSegment.querySelectorAll('.seg-btn')) {
    btn.addEventListener('click', async () => {
      applyThemeSegment(btn.dataset.themeChoice);
      // Save ONLY theme so unsaved API key edits are never committed accidentally
      await patchSettings({ theme: selectedTheme });
      const label =
        selectedTheme === 'dark'
          ? t('optThemeNameDark')
          : selectedTheme === 'system'
            ? t('optThemeNameSystem')
            : t('optThemeNameLight');
      showSaveToast(t('optToastTheme', { label }));
    });
  }

  if (els.uiLangTrigger && els.uiLangMenu) {
    els.uiLangTrigger.addEventListener('click', e => {
      e.stopPropagation();
      setUiLangMenuOpen(els.uiLangMenu.hidden);
    });
    for (const btn of els.uiLangMenu.querySelectorAll('.ui-lang-option')) {
      btn.addEventListener('click', async () => {
        setUiLangMenuOpen(false);
        const nextMode = normalizeUiLanguage(btn.dataset.uiLang);
        if (nextMode === selectedUiLanguage) return;
        applyUiLangControl(nextMode);
        refreshAllUiTranslations();
        await patchSettings({ uiLanguage: selectedUiLanguage });
        showSaveToast(t('optToastUiLang'));
      });
    }
    document.addEventListener('click', e => {
      if (!els.uiLangMenu.hidden && els.uiLangPicker && !els.uiLangPicker.contains(e.target)) {
        setUiLangMenuOpen(false);
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !els.uiLangMenu.hidden) {
        setUiLangMenuOpen(false);
        els.uiLangTrigger.focus();
      }
    });
  }

  for (const el of [els.geminiKey, els.geminiModels, els.openaiKey, els.openaiModels]) {
    el.addEventListener('input', () => refreshDefaultModelSelect());
  }

  els.testGeminiBtn.addEventListener('click', async () => {
    const models = parseModelsTextarea(els.geminiModels.value);
    const firstModel = models[0] || '';
    els.testGeminiBtn.disabled = true;
    setStatus(els.geminiStatus, 'loading', t('optTestingGemini', { model: firstModel || t('optNoModelFilled') }));
    try {
      const res = await testProviderConnection({
        providerType: 'gemini',
        apiKey: els.geminiKey.value.trim(),
        model: firstModel,
      });
      setStatus(
        els.geminiStatus,
        'ok',
        t('optTestSuccessDetail', {
          detail: res.detail,
          model: res.model,
          sec: (res.ms / 1000).toFixed(1),
        })
      );
    } catch (err) {
      setStatus(els.geminiStatus, 'err', err?.message || t('optTestFailed'));
    } finally {
      els.testGeminiBtn.disabled = false;
    }
  });

  els.testOpenaiBtn.addEventListener('click', async () => {
    const models = parseModelsTextarea(els.openaiModels.value);
    const firstModel = models[0] || '';
    els.testOpenaiBtn.disabled = true;
    setStatus(els.openaiStatus, 'loading', t('optTestingOpenai', { model: firstModel || t('optNoModelFilled') }));
    try {
      const res = await testProviderConnection({
        providerType: 'openai',
        apiKey: els.openaiKey.value.trim(),
        model: firstModel,
      });
      setStatus(
        els.openaiStatus,
        'ok',
        t('optTestSuccessDetail', {
          detail: res.detail,
          model: res.model,
          sec: (res.ms / 1000).toFixed(1),
        })
      );
    } catch (err) {
      setStatus(els.openaiStatus, 'err', err?.message || t('optTestFailed'));
    } finally {
      els.testOpenaiBtn.disabled = false;
    }
  });

  els.addRelayBtn.addEventListener('click', () => {
    createRelayItem({
      id: crypto.randomUUID(),
      name: '',
      baseUrl: '',
      apiKey: '',
      models: ['claude-sonnet-5-5', 'gpt-5.4', 'gemini-4-carbon'],
      capability: 'json_schema',
    });
    refreshDefaultModelSelect();
  });

  els.clearCacheBtn.addEventListener('click', async () => {
    await clearAllCache();
    await refreshCacheInfo();
    setStatus(els.cacheStatus, 'ok', t('optCacheCleared'));
  });

  els.saveBtn.addEventListener('click', () => void handleSave(true));

  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void handleSave(true);
    }
  });

  els.clearKeysBtn.addEventListener('click', async () => {
    if (!window.confirm(t('optConfirmClearKeys'))) {
      return;
    }
    const cleared = await clearAllApiKeys();
    dirtyDefaultModel = false;
    dirtyDefaultFocus = false;
    renderSettings(cleared);
    showSaveToast(t('optToastKeysCleared'));
  });

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (
        areaName === 'local' &&
        (LAST_RECORD_STORAGE_KEY in changes || LAST_IMAGE_STORAGE_KEY in changes)
      ) {
        void refreshCacheInfo();
      }
      if (areaName === 'local' && SETTINGS_STORAGE_KEY in changes) {
        const prev = changes[SETTINGS_STORAGE_KEY].oldValue;
        const next = changes[SETTINGS_STORAGE_KEY].newValue;
        if (next) {
          if (prev?.uiLanguage !== next.uiLanguage) {
            applyUiLangControl(next.uiLanguage);
            refreshAllUiTranslations();
          }
          applyThemeSegment(next.theme);
          applyLanguageSegment(next.outputLanguage);
          // Keep default model & focus synced with sidepanel changes unless user edited them here
          if (!dirtyDefaultModel && next.defaultModelRef !== undefined) {
            refreshDefaultModelSelect(next.defaultModelRef);
          }
          if (!dirtyDefaultFocus && next.defaultFocus) {
            els.defaultFocusSelect.value = next.defaultFocus;
          }
        }
      }
    });
  }

  window.addEventListener('pagehide', () => {
    themeController?.destroy();
  });
}

function renderSettings(settings) {
  applyUiLangControl(settings.uiLanguage);
  applyI18nToDocument(document);
  document.title = t('optionsTitle');
  updateUiLangTriggerLabel();

  els.geminiKey.value = settings.gemini.apiKey || '';
  els.geminiModels.value = (settings.gemini.models || []).join('\n');
  els.openaiKey.value = settings.openai.apiKey || '';
  els.openaiModels.value = (settings.openai.models || []).join('\n');

  els.relayList.innerHTML = '';
  for (const r of settings.relays || []) {
    createRelayItem(r);
  }
  updateEmptyRelayNote();

  refreshFocusSelect(settings.defaultFocus || 'auto');

  applyLanguageSegment(settings.outputLanguage);
  applyThemeSegment(settings.theme);
  refreshDefaultModelSelect(settings.defaultModelRef);
}

async function init() {
  const settings = await loadSettings();
  themeController = createThemeController(settings.theme);
  renderSettings(settings);
  bindStaticEvents();
  await refreshCacheInfo();
}

void init();
