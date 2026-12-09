// Shared constants across background, sidepanel, options, and providers.

export const MAX_MODEL_PIXELS = 5_000_000;
export const MAX_PASSTHROUGH_BYTES = 12 * 1024 * 1024; // 12 MiB safety cap for direct raw passthrough
export const MAX_SOURCE_PIXELS = 100_000_000;
export const MAX_SOURCE_DIMENSION = 32_768;
export const MAX_SOURCE_BYTES = 60 * 1024 * 1024; // 60 MiB
export const SMALL_IMAGE_EDGE_THRESHOLD = 512;
export const REQUEST_TIMEOUT_MS = 120_000; // 120s

export const MENU_ID_REVERSE = 'prompt-lens-reverse-image';
export const PENDING_TASK_KEY = 'pendingReverseTask';
// Local storage keys (stable across updates)
export const SETTINGS_STORAGE_KEY = 'promptLensSettingsV1';
export const LAST_RECORD_STORAGE_KEY = 'promptLensLastRecordV1';
export const LAST_IMAGE_STORAGE_KEY = 'promptLensLastImageV1';
export const THEME_PRELOAD_LOCAL_KEY = 'promptLensThemeMode';

export const OUTPUT_LANGUAGE_OPTIONS = [
  { value: 'en', label: '英文（English）', shortLabel: 'EN' },
  { value: 'zh', label: '中文（JSON 键名保留英文）', shortLabel: '中文' },
];

export const THEME_OPTIONS = [
  { value: 'light', label: '浅色模式（默认）', shortLabel: '浅色' },
  { value: 'dark', label: '深色模式', shortLabel: '深色' },
  { value: 'system', label: '跟随系统', shortLabel: '系统' },
];

export const FOCUS_OPTIONS = [
  { value: 'auto', labelKey: 'focusAuto', label: '自动判断' },
  { value: 'product', labelKey: 'focusProduct', label: '商品摄影' },
  { value: 'people', labelKey: 'focusPeople', label: '人物穿搭' },
  { value: 'poster', labelKey: 'focusPoster', label: '海报排版' },
  { value: 'illustration', labelKey: 'focusIllustration', label: '插画 / 3D' },
  { value: 'scene', labelKey: 'focusScene', label: '场景氛围' },
];

export const COMMON_ASPECT_RATIOS = [
  { label: '1:1', w: 1, h: 1 },
  { label: '4:5', w: 4, h: 5 },
  { label: '5:4', w: 5, h: 4 },
  { label: '3:4', w: 3, h: 4 },
  { label: '4:3', w: 4, h: 3 },
  { label: '2:3', w: 2, h: 3 },
  { label: '3:2', w: 3, h: 2 },
  { label: '10:16', w: 10, h: 16 },
  { label: '16:10', w: 16, h: 10 },
  { label: '9:16', w: 9, h: 16 },
  { label: '16:9', w: 16, h: 9 },
  { label: '1:2', w: 1, h: 2 },
  { label: '2:1', w: 2, h: 1 },
  { label: '9:21', w: 9, h: 21 },
  { label: '21:9', w: 21, h: 9 },
  { label: '1:3', w: 1, h: 3 },
  { label: '3:1', w: 3, h: 1 },
];

export const RECOMMENDED_GEMINI_MODELS = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-3.8-flash',
  'gemini-2.5-pro',
];

export const RECOMMENDED_OPENAI_MODELS = [
  'gpt-5.4',
  'gpt-4.1',
  'gpt-4o',
];

export const RELAY_CAPABILITY_MODES = [
  { value: 'json_schema', labelKey: 'capJsonSchema', label: '严格 JSON Schema' },
  { value: 'json_object', labelKey: 'capJsonObject', label: 'JSON Object 模式' },
  { value: 'prompt_only', labelKey: 'capPromptOnly', label: '仅提示词约束' },
];

export const MESSAGE_TYPES = {
  RESOLVE_TARGET: 'PL_RESOLVE_TARGET',
  EXPORT_ELEMENT_IMAGE: 'PL_EXPORT_ELEMENT_IMAGE',
  CAPTURE_VISIBLE_TAB: 'PL_CAPTURE_VISIBLE_TAB',
};
