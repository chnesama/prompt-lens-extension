import {
  SETTINGS_STORAGE_KEY,
  PENDING_TASK_KEY,
  LAST_RECORD_STORAGE_KEY,
  LAST_IMAGE_STORAGE_KEY,
  RECOMMENDED_GEMINI_MODELS,
  RECOMMENDED_OPENAI_MODELS,
} from './constants.js';
import { normalizeThemeMode } from './theme.js';
import { normalizeUiLanguage, t } from './i18n.js';

export function normalizeOutputLanguage(lang) {
  return lang === 'zh' ? 'zh' : 'en';
}

export function createDefaultSettings() {
  return {
    gemini: {
      apiKey: '',
      models: [...RECOMMENDED_GEMINI_MODELS],
    },
    openai: {
      apiKey: '',
      models: [...RECOMMENDED_OPENAI_MODELS],
    },
    relays: [
      // Each item: { id, name, baseUrl, apiKey, models: string[], capability: 'json_schema'|'json_object'|'prompt_only' }
    ],
    defaultModelRef: '', // format: "gemini:<model>" | "openai:<model>" | "relay:<relayId>:<model>"
    defaultFocus: 'auto',
    outputLanguage: 'en', // 'en' | 'zh'
    uiLanguage: 'auto', // 'auto' | 'zh' | 'en'
    theme: 'light', // 'light' (default) | 'dark' | 'system'
  };
}

export function normalizeSettings(raw) {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;

  const geminiModels = Array.isArray(raw.gemini?.models)
    ? raw.gemini.models.map(s => String(s).trim()).filter(Boolean)
    : def.gemini.models;

  const openaiModels = Array.isArray(raw.openai?.models)
    ? raw.openai.models.map(s => String(s).trim()).filter(Boolean)
    : def.openai.models;

  const relays = Array.isArray(raw.relays)
    ? raw.relays
        .filter(r => r && typeof r === 'object')
        .map(r => ({
          id: String(r.id || crypto.randomUUID()),
          name: String(r.name || t('optRelayDefaultName')).trim(),
          baseUrl: String(r.baseUrl || '').trim(),
          apiKey: String(r.apiKey || '').trim(),
          models: Array.isArray(r.models)
            ? r.models.map(m => String(m).trim()).filter(Boolean)
            : [],
          capability: ['json_schema', 'json_object', 'prompt_only'].includes(r.capability)
            ? r.capability
            : 'json_schema',
        }))
    : [];

  return {
    gemini: {
      apiKey: String(raw.gemini?.apiKey || '').trim(),
      models: geminiModels.length ? geminiModels : def.gemini.models,
    },
    openai: {
      apiKey: String(raw.openai?.apiKey || '').trim(),
      models: openaiModels.length ? openaiModels : def.openai.models,
    },
    relays,
    defaultModelRef: String(raw.defaultModelRef || ''),
    defaultFocus: String(raw.defaultFocus || 'auto'),
    outputLanguage: normalizeOutputLanguage(raw.outputLanguage),
    uiLanguage: normalizeUiLanguage(raw.uiLanguage),
    theme: normalizeThemeMode(raw.theme),
  };
}

/**
 * Flatten configured providers into selectable model entries for the sidepanel dropdown.
 */
export function listConfiguredModelChoices(settings) {
  const choices = [];
  if (settings.gemini.apiKey) {
    for (const model of settings.gemini.models) {
      choices.push({
        ref: `gemini:${model}`,
        providerType: 'gemini',
        providerLabel: t('providerGeminiLabel'),
        model,
        displayLabel: model,
        apiKey: settings.gemini.apiKey,
      });
    }
  }
  if (settings.openai.apiKey) {
    for (const model of settings.openai.models) {
      choices.push({
        ref: `openai:${model}`,
        providerType: 'openai',
        providerLabel: t('providerOpenaiLabel'),
        model,
        displayLabel: model,
        apiKey: settings.openai.apiKey,
      });
    }
  }
  for (const relay of settings.relays) {
    if (!relay.apiKey || !relay.baseUrl) continue;
    const relayLabel = relay.name || t('providerRelayLabel');
    for (const model of relay.models) {
      choices.push({
        ref: `relay:${relay.id}:${model}`,
        providerType: 'relay',
        providerLabel: relayLabel,
        relayId: relay.id,
        baseUrl: relay.baseUrl,
        capability: relay.capability || 'json_schema',
        model,
        displayLabel: `${relayLabel} / ${model}`,
        apiKey: relay.apiKey,
      });
    }
  }
  return choices;
}

export async function loadSettings() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return createDefaultSettings();
  }
  const data = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
  return normalizeSettings(data[SETTINGS_STORAGE_KEY]);
}

export async function saveSettings(settings) {
  const clean = normalizeSettings(settings);
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: clean });
  }
  return clean;
}

/**
 * Update only a subset of settings fields without overwriting unrelated unsaved edits.
 */
export async function patchSettings(partial) {
  const current = await loadSettings();
  return saveSettings({ ...current, ...partial });
}

export async function clearAllApiKeys() {
  const current = await loadSettings();
  current.gemini.apiKey = '';
  current.openai.apiKey = '';
  current.relays = current.relays.map(r => ({ ...r, apiKey: '' }));
  current.defaultModelRef = '';
  return saveSettings(current);
}

/**
 * Ephemeral session-only task handoff between background worker and sidepanel.
 */
export async function putPendingTask(task) {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
  await chrome.storage.session.set({ [PENDING_TASK_KEY]: task });
}

export async function consumePendingTask() {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return null;
  const data = await chrome.storage.session.get(PENDING_TASK_KEY);
  const task = data[PENDING_TASK_KEY] || null;
  if (task) {
    await chrome.storage.session.remove(PENDING_TASK_KEY);
  }
  return task;
}

/**
 * Persist the latest reverse-prompt analysis using two separate storage keys:
 *  - LAST_RECORD_STORAGE_KEY: lightweight text/JSON/metadata (~few KB)
 *  - LAST_IMAGE_STORAGE_KEY:  image payload written ONLY once per completed analysis
 *
 * This guarantees editing prompts or switching tabs never rewrites megabytes of image data.
 * If storing the full image fails (e.g. quota exceeded), falls back to an optional compressed
 * preview blob or text-only record with an explicit `imageOmittedReason` for the UI.
 */
export async function saveLastRecord(record, imagePayload = null, fallbackPreviewBuilder = null) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return { ok: false, imageSaved: false };
  if (!record || typeof record !== 'object') return { ok: false, imageSaved: false };

  const recordId = record.recordId || crypto.randomUUID();
  let imageSaved = false;
  let canReanalyze = false;
  let imageOmittedReason = '';
  let imageOmittedCode = '';

  if (imagePayload && imagePayload.imageBase64) {
    try {
      await chrome.storage.local.set({
        [LAST_IMAGE_STORAGE_KEY]: {
          recordId,
          imageBase64: imagePayload.imageBase64,
          mime: imagePayload.mime || 'image/jpeg',
          isPreviewOnly: false,
        },
      });
      imageSaved = true;
      canReanalyze = true;
    } catch {
      // Full image failed (likely quota); try compressed preview if caller supplied a builder
      let previewOk = false;
      if (typeof fallbackPreviewBuilder === 'function') {
        try {
          const preview = await fallbackPreviewBuilder();
          if (preview?.imageBase64) {
            await chrome.storage.local.set({
              [LAST_IMAGE_STORAGE_KEY]: {
                recordId,
                imageBase64: preview.imageBase64,
                mime: preview.mime || 'image/jpeg',
                isPreviewOnly: true,
              },
            });
            previewOk = true;
            imageSaved = true;
            canReanalyze = false;
            imageOmittedCode = 'preview_only';
            imageOmittedReason = t('cachePreviewOnlyNotice');
          }
        } catch {
          previewOk = false;
        }
      }
      if (!previewOk) {
        await chrome.storage.local.remove(LAST_IMAGE_STORAGE_KEY).catch(() => {});
        imageSaved = false;
        canReanalyze = false;
        imageOmittedCode = 'omitted';
        imageOmittedReason = t('cacheOmittedNotice');
      }
    }
  } else {
    await chrome.storage.local.remove(LAST_IMAGE_STORAGE_KEY).catch(() => {});
    if (record.imageOmittedCode) {
      imageOmittedCode = record.imageOmittedCode;
    }
    if (record.imageOmittedReason) {
      imageOmittedReason = record.imageOmittedReason;
    }
  }

  const textRecord = {
    ...record,
    recordId,
    hasCachedImage: imageSaved,
    canReanalyze,
    imageOmittedCode,
    imageOmittedReason,
  };

  try {
    await chrome.storage.local.set({ [LAST_RECORD_STORAGE_KEY]: textRecord });
    return { ok: true, recordId, imageSaved, canReanalyze, imageOmittedCode, imageOmittedReason };
  } catch {
    return { ok: false, recordId, imageSaved: false, canReanalyze: false, imageOmittedCode, imageOmittedReason };
  }
}

/**
 * Lightweight metadata-only update for prompt edits and tab switches.
 * Never touches LAST_IMAGE_STORAGE_KEY.
 */
export async function updateLastRecordUiState(patch) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return false;
  const data = await chrome.storage.local.get(LAST_RECORD_STORAGE_KEY);
  const existing = data[LAST_RECORD_STORAGE_KEY];
  if (!existing || typeof existing !== 'object') return false;
  const next = {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
  };
  try {
    await chrome.storage.local.set({ [LAST_RECORD_STORAGE_KEY]: next });
    return true;
  } catch {
    return false;
  }
}

/**
 * Load combined last record (text metadata + matching image payload if available).
 */
export async function loadLastRecord() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  const data = await chrome.storage.local.get([LAST_RECORD_STORAGE_KEY, LAST_IMAGE_STORAGE_KEY]);
  const rec = data[LAST_RECORD_STORAGE_KEY];
  if (!rec || typeof rec !== 'object') return null;

  const img = data[LAST_IMAGE_STORAGE_KEY];
  const matchedImage =
    img && typeof img === 'object' && (!rec.recordId || img.recordId === rec.recordId)
      ? img
      : null;

  return {
    ...rec,
    imagePayload: matchedImage,
  };
}

export async function clearLastRecord() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.remove([LAST_RECORD_STORAGE_KEY, LAST_IMAGE_STORAGE_KEY]);
}

/**
 * Clear ALL cached reverse-prompt data (local text record + image + session pending task),
 * while preserving user settings & API keys.
 */
export async function clearAllCache() {
  const jobs = [];
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    jobs.push(chrome.storage.local.remove([LAST_RECORD_STORAGE_KEY, LAST_IMAGE_STORAGE_KEY]));
  }
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    jobs.push(chrome.storage.session.remove(PENDING_TASK_KEY));
  }
  await Promise.all(jobs);
}

export async function getCacheSummary() {
  const rec = await loadLastRecord();
  if (!rec) {
    return { hasRecord: false, bytes: 0, savedAt: 0, model: '' };
  }
  let bytes = 0;
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.getBytesInUse) {
      bytes = await chrome.storage.local.getBytesInUse([
        LAST_RECORD_STORAGE_KEY,
        LAST_IMAGE_STORAGE_KEY,
      ]);
    }
  } catch {
    // fallback below
  }
  if (!bytes) {
    try {
      bytes = new TextEncoder().encode(JSON.stringify(rec)).length;
    } catch {
      bytes = 0;
    }
  }
  return {
    hasRecord: true,
    bytes,
    savedAt: Number(rec.savedAt || 0),
    model: String(rec.result?.model || ''),
  };
}
