/**
 * Lightweight zero-dependency bilingual i18n helper (Simplified Chinese & English).
 * Supports uiLanguage modes: 'auto' (follows browser UI language), 'zh', or 'en'.
 */

export const MESSAGES = {
  zh: {
    // Document titles & common
    sidepanelTitle: '词镜 · Prompt Lens',
    optionsTitle: '设置 · 词镜 Prompt Lens',
    contextMenuTitle: '反推提示词',

    // Topbar & quick buttons
    btnPickLocal: '选图',
    btnPickLocalTitle: '从电脑选择图片',
    btnSettings: '设置',
    btnSettingsTitle: '配置 API 密钥、语言与主题',
    langQuickEn: 'EN',
    langQuickZh: '中文',
    langQuickTitleEn: '当前反推语言：英文（点击切换为中文）',
    langQuickTitleZh: '当前反推语言：中文（点击切换为英文）',
    themeTitleLight: '当前：浅色模式（点击切换为深色）',
    themeTitleDark: '当前：深色模式（点击切换为跟随系统）',
    themeTitleSystem: '当前：跟随系统外观（点击切换为浅色）',

    // Sidepanel setup banner & empty stage
    setupBannerTitle: '尚未配置视觉模型密钥',
    setupBannerDesc: '请先在设置页填写 Gemini、OpenAI 或中转站 API 密钥。',
    setupBannerBtn: '去配置',
    emptyTitle: '在网页图片上右键「反推提示词」',
    emptySub: '也可以直接拖入图片、按 ⌘V / Ctrl+V 粘贴截图，或点下方选图',
    emptyPickBtn: '选择本地图片',

    // Photo preview & source pills
    photoZoomTitle: '点击放大查看原图细节',
    previewImgAlt: '当前待反推的图片',
    lightboxAria: '放大查看图片',
    lightboxCloseAria: '关闭放大视图',
    lightboxImgAlt: '放大预览',
    sourceOriginal: '原图',
    sourceVector: '矢量渲染',
    sourceScreenshot: '截图',
    sourceLocal: '本地图',
    sourceDropped: '拖入图片',
    sourcePasted: '粘贴截图',
    btnClearPhoto: '清空',
    smallImageWarn: '图片较小（{w}×{h}），反推的细节可能有限，建议先在网页打开大图再反推。',

    // Sidepanel controls & focus options
    controlsAria: '反推参数',
    labelVisionModel: '视觉模型',
    labelFocus: '观察重点',
    selectNoKeyOption: '请先配置 API 密钥',
    btnAnalyze: '分析',
    btnReanalyze: '重新分析',
    btnReanalyzeTitle: '使用当前模型、观察重点与输出语言重新分析',
    focusAuto: '自动判断',
    focusProduct: '商品摄影',
    focusPeople: '人物穿搭',
    focusPoster: '海报排版',
    focusIllustration: '插画 / 3D',
    focusScene: '场景氛围',

    // Loading & errors
    loadingPreparing: '正在准备图片…',
    loadingGeneric: '正在分析…',
    loadingPreprocess: '正在读取并预处理图片…',
    loadingFetchWeb: '正在获取网页原图…',
    loadingValidateSize: '正在校验图片尺寸…',
    loadingCallingModel: '正在调用 {model} 分析画面…',
    loadingValidating: '正在校验输出结构…',
    loadingRepairing: '输出结构有缺漏，正在自动修复一次…',
    btnCancel: '取消',
    errorDefaultTitle: '分析失败',
    errorReverseTitle: '反推失败',
    errorReadImageTitle: '图片读取失败',
    errorAcquireTitle: '取图失败',
    errorNotFoundTitle: '未找到图片',
    errorNoModelTitle: '尚未配置模型',
    errorNoModelMsg: '请先在设置页配置至少一个视觉模型的 API 密钥。',
    errorReadImageFallback: '无法读取这张图片。',
    errorAcquireFallback: '无法获取这张网页图片。',
    errorModelFallback: '调用模型失败，请重试。',
    errorAttemptsSummary: '查看取图降级记录',
    btnRetry: '重试',
    btnCheckSettings: '检查设置',
    contextNotFoundHint:
      '未在右键位置检测到图片。如果是特殊网页或浏览器内置页面，可直接把图片拖进侧栏或按 ⌘V / Ctrl+V 粘贴截图。',
    contextNotFoundShort: '未在右键位置找到图片，可直接拖入图片或粘贴截图。',
    contextNotFoundKeepPrev:
      '刚才右键位置未检测到图片，已保留上一次反推结果。也可直接拖入图片或按 ⌘V / Ctrl+V 粘贴截图。',

    // Output card & footer
    outputCardAria: '反推结果',
    tabsAria: '输出格式',
    tabPrompt: '生图提示词',
    tabJson: '完整 JSON',
    btnResetEdit: '恢复原文',
    promptEditorAria: '生图提示词（可直接修改后再复制）',
    partialNotice: '结构化字段不完整，但已提取出可用提示词；建议先核对内容或点击重新分析。',
    jsonSyncNote: '已将上方修改后的提示词同步进 JSON 的 prompt 字段（其他结构字段未自动改动）。',
    uncertainDefaultSummary: '可能不准的地方',
    uncertainCountSummary: '可能不准的地方（{count}）',
    copyPrompt: '复制生图提示词',
    copyJson: '复制完整 JSON',
    copiedPrompt: '已复制生图提示词 ✓',
    copiedJson: '已复制完整 JSON ✓',
    copyFailed: '复制失败，请手动全选复制',
    metaDefault: '单图上限 500 万像素 · 保留最近一次记录',
    metaResult: '{model} · {lang} · {sec} 秒{tokens}',
    metaTokens: ' · {count} tokens',
    dropOverlayText: '松开鼠标即可载入图片并反推',

    // Contextual banners & cache degradation
    langSwitchCanReanalyze: '已切换为{lang}输出，点击「重新分析」即可按{lang}重新生成。',
    langSwitchNext: '已切换为{lang}输出，下次反推将使用{lang}。',
    langNameZh: '中文',
    langNameEn: '英文',
    cachePreviewOnlyNotice: '原图体积过大，仅缓存了压缩预览图；如需重新分析请重新选图。',
    cacheOmittedNotice: '图片体积过大未缓存，已保留提示词与 JSON；如需重新分析请重新选图。',

    // Options page
    optionsSubtitle:
      '配置视觉分析模型的 API 密钥、中转站、输出语言与外观主题。默认仅在本地保留最近一次反推记录，可随时一键清除缓存。',
    optSectionPrefs: '偏好与外观',
    optDefaultModel: '默认视觉模型',
    optDefaultFocus: '默认观察重点',
    optOutputLang: '反推提示词语言',
    optOutputLangEn: '英文 (EN)',
    optOutputLangZh: '中文',
    optOutputLangTip:
      '选择中文时，生图提示词为中文，完整 JSON 保持英文键名、冒号后的内容为中文（画面原文文字不翻译）。',
    optTheme: '外观主题',
    optThemeLight: '浅色',
    optThemeDark: '深色',
    optThemeSystem: '跟随系统',
    optThemeTip: '默认为浅色暖纸模式；深色模式采用低眩光暗房炭灰配色，方便与设计软件搭配使用。',
    optUiLang: '界面语言',
    optUiLangAuto: '跟随浏览器',
    optUiLangAutoShort: '自动',
    optUiLangZh: '简体中文',
    optUiLangEn: 'English',
    optNoModelOption: '请先填写至少一个服务的密钥与模型',

    optGeminiTitle: 'Gemini 官方',
    optGeminiHintPrefix: '直连 Google AI Studio（',
    optGeminiHintSuffix: '），默认启用高分辨率看图与 JSON Schema。',
    optOpenaiTitle: 'OpenAI 官方',
    optOpenaiHintPrefix: '使用 Responses API（',
    optOpenaiHintMid: '），启用 ',
    optOpenaiHintSuffix: ' 与严格 JSON Schema。',
    optBtnTest: '测试连接',
    optApiKey: 'API 密钥',
    optShow: '显示',
    optHide: '隐藏',
    optGeminiModelsLabel: '可用模型 ID（每行一个，建议用视觉能力最强的型号）',
    optOpenaiModelsLabel: '可用模型 ID（每行一个）',

    optRelaySectionTitle: 'OpenAI 兼容中转站',
    optRelaySectionHint:
      '支持配置多个第三方中转站，也可通过中转站调用 Claude / Gemini / GPT 等任意视觉模型。点击「测试连接」会自动识别该中转站支持的结构化输出档位。',
    optBtnAddRelay: '+ 添加中转站',
    optEmptyRelay: '尚未添加中转站，点击右上角「+ 添加中转站」即可配置。',
    optRelayDefaultTitle: '中转站',
    optRelayNewTitle: '新中转站',
    optRelayDefaultName: '自定义中转站',
    optBtnRemove: '删除',
    optRelayNameLabel: '名称',
    optRelayNamePlaceholder: '例如：主力中转',
    optRelayUrlLabel: 'Base URL',
    optRelayCapLabel: '结构化输出能力档位',
    optRelayModelsLabel: '模型 ID（每行一个）',
    optRelayHttpWarn:
      '当前 Base URL 使用明文 HTTP，API 密钥与图片在传输中存在泄露风险，建议改用 HTTPS（仅本机或内网自建服务可忽略）。',
    capJsonSchema: '严格 JSON Schema',
    capJsonObject: 'JSON Object 模式',
    capPromptOnly: '仅提示词约束',
    capJsonObjectShort: 'JSON Object',

    optPrivacyTitle: '缓存与隐私',
    optPrivacyItem1:
      '右键选中的图片会在本地检查尺寸（单图不超过 500 万像素），直接从你的浏览器发往所选模型服务商，不经过任何额外服务器。',
    optPrivacyItem2Prefix: 'API 密钥仅保存在本机浏览器的 ',
    optPrivacyItem2Suffix: ' 中，不同步到云端账号，卸载扩展即自动清除。',
    optPrivacyItem3Prefix: '分析完成后仅在本地保留',
    optPrivacyItem3Strong: '最后一次',
    optPrivacyItem3Suffix: '反推记录，关闭侧栏再打开不会丢失；发起新反推时自动删除旧记录。',
    optCacheChecking: '本地缓存状态：正在检测…',
    optCacheEmpty: '本地缓存状态：无缓存',
    optCachePresent: '本地缓存状态：已保留最近 1 次反推记录（约 {size}{model}）',
    optBtnClearCache: '清除所有缓存',
    optBtnClearKeys: '清除全部 API 密钥',
    optBtnSave: '保存设置',

    // Options dynamic status & toasts
    optToastSaved: '设置已保存 ✓',
    optToastLangZh: '已切换为中文输出 ✓',
    optToastLangEn: '已切换为英文输出 ✓',
    optToastTheme: '外观已切换为{label} ✓',
    optToastUiLang: '界面语言已切换 ✓',
    optThemeNameLight: '浅色模式',
    optThemeNameDark: '深色模式',
    optThemeNameSystem: '跟随系统',
    optTestingGemini: '正在测试 Gemini（{model}）…',
    optTestingOpenai: '正在测试 OpenAI（{model}）…',
    optTestingRelay: '正在用测试图探测 {model} 的连通性与能力档位…',
    optNoModelFilled: '未填模型',
    optModelFallback: '模型',
    optTestSuccessDetail: '{detail}（模型：{model}，耗时 {sec} 秒）',
    optTestFailed: '连接失败',
    optRelayTestFailed: '测试连接失败',
    optCacheCleared: '已清除所有缓存记录（API 密钥与偏好设置未受影响）。',
    optConfirmClearKeys: '确定要清除所有已保存的 API 密钥吗？模型列表和中转站地址会保留。',
    optToastKeysCleared: '已清除全部 API 密钥',

    // Provider labels & errors
    providerGeminiLabel: 'Gemini 官方',
    providerOpenaiLabel: 'OpenAI 官方',
    providerRelayLabel: '中转站',
    errUnsupportedProvider: '不支持的服务商类型：{type}',
    errSchemaInvalid: '模型输出不符合 JSON 格式要求（{detail}），请点击重试或切换模型。',
    errMissingApiKey: '请先填写 API 密钥。',
    errMissingModelId: '请至少填写一个模型 ID。',
    errMissingBaseUrl: '请先填写中转站的 Base URL。',
    errInvalidBaseUrl: '中转站 Base URL 格式不正确，请以 https:// 开头。',
    errInvalidBaseUrlProtocol: '中转站地址必须使用 http:// 或 https:// 协议。',
    errRelayTestFailed: '中转站测试连接失败。',
    testGeminiOkJson: '连接成功，返回 JSON 正常',
    testOpenaiOkSchema: '连接成功，严格 JSON Schema 正常',
    testOkGeneric: '连接成功（已收到模型响应）',
    testRelayDetected: '连接成功，已自动识别能力档位：{mode}',
    testRelayGeneric: '连接成功（档位：{mode}）',

    errAuth: '{provider} API 密钥无效或无权限，请检查设置页中的密钥{suffix}',
    errRateLimit: '{provider} 触发限流或额度不足{suffix}',
    errNotFound: '{provider} 接口地址或模型 ID 不存在（模型可能已下线或名称有误），请检查或更换模型 ID{suffix}',
    errBadRequest: '{provider} 请求参数被拒绝{suffix}',
    errServer: '{provider} 服务暂时不可用（HTTP {status}），请稍后重试{suffix}',
    errHttp: '{provider} 请求失败（HTTP {status}）{suffix}',
    errAborted: '已取消本次分析。',
    errTimeout: '请求超过 {sec} 秒未响应，请检查网络或切换模型重试。',
    errNetwork: '网络连接失败：{detail}',
    errNetworkFallback: '无法连接到服务商接口',

    errGeminiParse: 'Gemini 返回了无法解析的响应。',
    errGeminiBlocked: '图片被 Gemini 安全策略拦截（{reason}），无法反推。',
    errGeminiNoCandidate: 'Gemini 未返回有效候选结果。',
    errGeminiFinishSafety: '内容触发 Gemini 安全或合规限制（{reason}），无法生成反推结果。',
    errGeminiEmpty: 'Gemini 返回了空文本，请重试。',

    errOpenaiParse: 'OpenAI 返回了无法解析的响应。',
    errOpenaiFailed: 'OpenAI 处理失败（{msg}）',
    errOpenaiUnknown: '未知错误',
    errOpenaiRefusal: 'OpenAI 安全策略拒绝分析该图片（{reason}）。',
    errOpenaiRestricted: '内容受限',
    errOpenaiIncomplete: 'OpenAI 响应未完成（{reason}），请重试。',
    errOpenaiEmpty: 'OpenAI 返回了空内容，请重试。',

    errRelayParse: '{provider} 返回了无法解析的响应。',
    errRelayNoChoice: '{provider} 未返回有效结果。',
    errRelayRefusal: '模型拒绝分析该图片（{reason}）。',
    errRelayContentFilter: '内容触发模型安全过滤，无法生成反推结果。',
    errRelayEmpty: '{provider} 返回了空内容，请重试。',

    // Acquisition & preprocess & image header errors
    acqNotImage: '返回内容不是图片（{ct}）',
    acqEmptyData: '返回数据为空',
    acqNoRefererSupport: '缺少来源页面地址或不支持 DNR 规则',
    acqInvalidImageUrl: '图片地址无效',
    acqUnsupportedPageProtocol: '来源页面地址不支持 Referer 补全',
    acqNoSourceTab: '缺少源标签页信息',
    acqPageExportFailed: '页面导出失败',
    acqNoRect: '无法确定元素在画面中的位置',
    acqCrossOriginIframe: '元素位于跨域 iframe 内，无法精确计算截图区域',
    acqCaptureFailed: '截图失败',
    acqOutOfViewport: '目标图片不在当前可见视口内',
    acqCropFailed: '裁剪截图失败',
    acqStageCanvas: '正在读取页面画布图像…',
    acqStageBlob: '正在从页面读取临时图像…',
    acqStageDirect: '正在获取原图…',
    acqStageAlt: '正在尝试备选图片地址（{idx}/{total}）…',
    acqStageReferer: '遇到防盗链，正在补全来源重试…',
    acqStageContentExport: '正在尝试从网页画面导出原图…',
    acqStageScreenshot: '原图受限，正在截取可见画面区域…',
    acqAttemptCanvas: '直接画布数据（{reason}）',
    acqAttemptDataUrl: 'Data URL 解码（{reason}）',
    acqAttemptBlob: '页面 Blob 导出（{reason}）',
    acqAttemptDirect: '直接下载（{reason}）',
    acqAttemptReferer: '补全 Referer 下载（{reason}）',
    acqAttemptContent: '页面画布导出（{reason}）',
    acqAttemptScreenshot: '可见区域截图（{reason}）',
    acqAllFailed: '无法获取这张网页图片。可直接将图片拖入侧栏或按 ⌘V / Ctrl+V 粘贴截图。',
    swCaptureFailed: '无法截取当前标签页画面',

    prepEmptyFile: '图片文件为空。',
    prepTooLargeBytes: '图片文件超过 60 MiB 上限，请先压缩后再试。',
    prepTooLargePixels: '原图尺寸 {w} × {h} 超出 1 亿像素 / 单边 32,768 像素上限，请缩小后再试。',
    prepCanvasFailed: '浏览器无法创建离屏画布进行图片处理。',
    prepReencodeFailed: '图片重编码失败，请换一张图片重试。',

    hdrIncomplete: '图片数据不完整或格式不受支持。',
    hdrHeicUnsupported: '暂不支持 HEIC / HEIF 格式，请先转换为 JPG、PNG 或 WebP 后再试。',
    hdrPngCorrupt: 'PNG 文件头损坏。',
    hdrPngIncomplete: 'PNG 文件不完整。',
    hdrWebpCorrupt: 'WebP (VP8) 帧头损坏。',
    hdrWebpNoDims: '无法解析 WebP 尺寸。',
    hdrGifCorrupt: 'GIF 文件头损坏。',
    hdrJpegInvalidDims: 'JPEG 尺寸无效。',
    hdrJpegNoDims: '无法解析 JPEG 尺寸，文件可能不完整。',
    hdrTiffUnsupported: '暂不支持 TIFF 格式，请先转为 JPG 或 PNG 后再试。',
    hdrUnsupportedFormat: '不支持的图片格式，请使用 JPEG、PNG、WebP、AVIF 或 GIF。',
  },

  en: {
    // Document titles & common
    sidepanelTitle: 'Prompt Lens',
    optionsTitle: 'Settings · Prompt Lens',
    contextMenuTitle: 'Reverse Image Prompt',

    // Topbar & quick buttons
    btnPickLocal: 'Image',
    btnPickLocalTitle: 'Choose a local image',
    btnSettings: 'Settings',
    btnSettingsTitle: 'Configure API keys, language, and theme',
    langQuickEn: 'EN',
    langQuickZh: '中文',
    langQuickTitleEn: 'Output language: English (click to switch to Chinese)',
    langQuickTitleZh: 'Output language: Chinese (click to switch to English)',
    themeTitleLight: 'Theme: Light (click to switch to Dark)',
    themeTitleDark: 'Theme: Dark (click to follow System)',
    themeTitleSystem: 'Theme: System (click to switch to Light)',

    // Sidepanel setup banner & empty stage
    setupBannerTitle: 'No Vision Model API Key Configured',
    setupBannerDesc: 'Add a Gemini, OpenAI, or custom relay API key in Settings to get started.',
    setupBannerBtn: 'Configure',
    emptyTitle: 'Right-click any image → "Reverse Image Prompt"',
    emptySub: 'Or drag an image here, press ⌘V / Ctrl+V to paste a screenshot, or pick a file below',
    emptyPickBtn: 'Choose Local Image',

    // Photo preview & source pills
    photoZoomTitle: 'Click to inspect full image',
    previewImgAlt: 'Current image to analyze',
    lightboxAria: 'Zoomed image preview',
    lightboxCloseAria: 'Close zoom preview',
    lightboxImgAlt: 'Enlarged preview',
    sourceOriginal: 'Original',
    sourceVector: 'Vector',
    sourceScreenshot: 'Screenshot',
    sourceLocal: 'Local',
    sourceDropped: 'Dropped',
    sourcePasted: 'Pasted',
    btnClearPhoto: 'Clear',
    smallImageWarn:
      'Small image ({w}×{h}) may limit fine details. Open the full-size image on the page for best results.',

    // Sidepanel controls & focus options
    controlsAria: 'Analysis Controls',
    labelVisionModel: 'Vision Model',
    labelFocus: 'Focus',
    selectNoKeyOption: 'Configure an API key first',
    btnAnalyze: 'Analyze',
    btnReanalyze: 'Re-run',
    btnReanalyzeTitle: 'Re-analyze using the current model, focus, and output language',
    focusAuto: 'Auto',
    focusProduct: 'Product',
    focusPeople: 'Portrait / Outfit',
    focusPoster: 'Poster / Design',
    focusIllustration: 'Illustration / 3D',
    focusScene: 'Scene / Mood',

    // Loading & errors
    loadingPreparing: 'Preparing image…',
    loadingGeneric: 'Analyzing…',
    loadingPreprocess: 'Reading and preprocessing image…',
    loadingFetchWeb: 'Fetching original web image…',
    loadingValidateSize: 'Checking image dimensions…',
    loadingCallingModel: 'Analyzing image with {model}…',
    loadingValidating: 'Validating output structure…',
    loadingRepairing: 'Incomplete JSON structure, running one auto-repair…',
    btnCancel: 'Cancel',
    errorDefaultTitle: 'Analysis Failed',
    errorReverseTitle: 'Reverse Prompt Failed',
    errorReadImageTitle: 'Failed to Read Image',
    errorAcquireTitle: 'Image Fetch Failed',
    errorNotFoundTitle: 'No Image Found',
    errorNoModelTitle: 'No Model Configured',
    errorNoModelMsg: 'Please add at least one vision model API key in Settings.',
    errorReadImageFallback: 'Unable to read this image.',
    errorAcquireFallback: 'Unable to fetch this web image.',
    errorModelFallback: 'Model request failed. Please try again.',
    errorAttemptsSummary: 'View fetch fallback log',
    btnRetry: 'Retry',
    btnCheckSettings: 'Open Settings',
    contextNotFoundHint:
      'No image detected at the right-click position. On restricted or built-in pages, drag an image here or press ⌘V / Ctrl+V to paste a screenshot.',
    contextNotFoundShort: 'No image found where you clicked. Drag an image here or paste a screenshot.',
    contextNotFoundKeepPrev:
      'No image detected where you right-clicked — keeping your previous result. You can also drag an image or press ⌘V / Ctrl+V.',

    // Output card & footer
    outputCardAria: 'Analysis Output',
    tabsAria: 'Output Format',
    tabPrompt: 'Prompt',
    tabJson: 'Full JSON',
    btnResetEdit: 'Reset',
    promptEditorAria: 'Generation prompt (editable before copying)',
    partialNotice:
      'Some structured fields are incomplete, but a usable prompt was extracted. Review it or click Re-run.',
    jsonSyncNote:
      'Your edited prompt is synced into the JSON prompt field below (other fields remain unchanged).',
    uncertainDefaultSummary: 'Uncertain details',
    uncertainCountSummary: 'Uncertain details ({count})',
    copyPrompt: 'Copy Prompt',
    copyJson: 'Copy Full JSON',
    copiedPrompt: 'Prompt Copied ✓',
    copiedJson: 'Full JSON Copied ✓',
    copyFailed: 'Copy failed — please select and copy manually',
    metaDefault: 'Up to 5 MP per image · Keeps latest record locally',
    metaResult: '{model} · {lang} · {sec}s{tokens}',
    metaTokens: ' · {count} tokens',
    dropOverlayText: 'Drop image to load and reverse-engineer',

    // Contextual banners & cache degradation
    langSwitchCanReanalyze: 'Switched output to {lang}. Click "Re-run" to regenerate in {lang}.',
    langSwitchNext: 'Switched output to {lang}. Your next analysis will use {lang}.',
    langNameZh: 'Chinese',
    langNameEn: 'English',
    cachePreviewOnlyNotice:
      'Original image was too large; only a compressed preview was cached. Pick the image again to re-analyze.',
    cacheOmittedNotice:
      'Image was too large to cache, but your prompt and JSON were kept. Pick the image again to re-analyze.',

    // Options page
    optionsSubtitle:
      'Configure API keys, OpenAI-compatible relays, output language, and theme. Only the latest analysis is cached locally and can be cleared anytime.',
    optSectionPrefs: 'Preferences & Appearance',
    optDefaultModel: 'Default Vision Model',
    optDefaultFocus: 'Default Focus',
    optOutputLang: 'Prompt Output Language',
    optOutputLangEn: 'English (EN)',
    optOutputLangZh: 'Chinese (中文)',
    optOutputLangTip:
      'In Chinese mode, the generation prompt is in Simplified Chinese; JSON keeps English keys with Chinese values (in-image text stays verbatim).',
    optTheme: 'Theme',
    optThemeLight: 'Light',
    optThemeDark: 'Dark',
    optThemeSystem: 'System',
    optThemeTip:
      'Warm paper light mode by default; dark mode uses low-glare charcoal tones suited for creative tools.',
    optUiLang: 'Interface Language',
    optUiLangAuto: 'Auto (Browser)',
    optUiLangAutoShort: 'Auto',
    optUiLangZh: '简体中文',
    optUiLangEn: 'English',
    optNoModelOption: 'Add at least one provider API key & model first',

    optGeminiTitle: 'Google Gemini (Official)',
    optGeminiHintPrefix: 'Connects directly to Google AI Studio (',
    optGeminiHintSuffix: ') with high-res vision and JSON Schema enabled.',
    optOpenaiTitle: 'OpenAI (Official)',
    optOpenaiHintPrefix: 'Uses the Responses API (',
    optOpenaiHintMid: ') with ',
    optOpenaiHintSuffix: ' and strict JSON Schema.',
    optBtnTest: 'Test Connection',
    optApiKey: 'API Key',
    optShow: 'Show',
    optHide: 'Hide',
    optGeminiModelsLabel: 'Model IDs (one per line; strongest vision model recommended)',
    optOpenaiModelsLabel: 'Model IDs (one per line)',

    optRelaySectionTitle: 'OpenAI-Compatible Relays',
    optRelaySectionHint:
      'Add one or more custom relays to use Claude, Gemini, GPT, or any vision model. "Test Connection" automatically detects the supported structured output mode.',
    optBtnAddRelay: '+ Add Relay',
    optEmptyRelay: 'No custom relays yet. Click "+ Add Relay" above to configure one.',
    optRelayDefaultTitle: 'Relay',
    optRelayNewTitle: 'New Relay',
    optRelayDefaultName: 'Custom Relay',
    optBtnRemove: 'Remove',
    optRelayNameLabel: 'Name',
    optRelayNamePlaceholder: 'e.g., Main Relay',
    optRelayUrlLabel: 'Base URL',
    optRelayCapLabel: 'Structured Output Mode',
    optRelayModelsLabel: 'Model IDs (one per line)',
    optRelayHttpWarn:
      'This Base URL uses unencrypted HTTP. Your API key and images could be exposed in transit — HTTPS is strongly recommended (safe to ignore for localhost/LAN).',
    capJsonSchema: 'Strict JSON Schema',
    capJsonObject: 'JSON Object Mode',
    capPromptOnly: 'Prompt-Only Fallback',
    capJsonObjectShort: 'JSON Object',

    optPrivacyTitle: 'Cache & Privacy',
    optPrivacyItem1:
      'Images are checked locally (up to 5 MP) and sent directly from your browser to your selected model provider — never through any intermediary server.',
    optPrivacyItem2Prefix: 'API keys are stored solely in your local browser ',
    optPrivacyItem2Suffix: ', never synced to cloud accounts, and removed automatically on uninstall.',
    optPrivacyItem3Prefix: 'Only your ',
    optPrivacyItem3Strong: 'latest',
    optPrivacyItem3Suffix:
      ' analysis is cached locally so reopening the side panel preserves your work; each new analysis replaces the previous record.',
    optCacheChecking: 'Local cache: checking…',
    optCacheEmpty: 'Local cache: empty',
    optCachePresent: 'Local cache: 1 latest record (~{size}{model})',
    optBtnClearCache: 'Clear Cache',
    optBtnClearKeys: 'Clear All API Keys',
    optBtnSave: 'Save Settings',

    // Options dynamic status & toasts
    optToastSaved: 'Settings saved ✓',
    optToastLangZh: 'Output switched to Chinese ✓',
    optToastLangEn: 'Output switched to English ✓',
    optToastTheme: 'Theme switched to {label} ✓',
    optToastUiLang: 'Interface language updated ✓',
    optThemeNameLight: 'Light',
    optThemeNameDark: 'Dark',
    optThemeNameSystem: 'System',
    optTestingGemini: 'Testing Gemini ({model})…',
    optTestingOpenai: 'Testing OpenAI ({model})…',
    optTestingRelay: 'Probing {model} connectivity & structured output mode…',
    optNoModelFilled: 'no model set',
    optModelFallback: 'model',
    optTestSuccessDetail: '{detail} (model: {model}, {sec}s)',
    optTestFailed: 'Connection failed',
    optRelayTestFailed: 'Relay connection test failed',
    optCacheCleared: 'All cached records cleared (API keys and preferences kept).',
    optConfirmClearKeys:
      'Clear all saved API keys? Model lists and relay Base URLs will be kept.',
    optToastKeysCleared: 'All API keys cleared',

    // Provider labels & errors
    providerGeminiLabel: 'Gemini Official',
    providerOpenaiLabel: 'OpenAI Official',
    providerRelayLabel: 'Relay',
    errUnsupportedProvider: 'Unsupported provider type: {type}',
    errSchemaInvalid: 'Model output did not match the JSON schema ({detail}). Retry or try another model.',
    errMissingApiKey: 'Please enter an API key first.',
    errMissingModelId: 'Please enter at least one model ID.',
    errMissingBaseUrl: 'Please enter the relay Base URL first.',
    errInvalidBaseUrl: 'Invalid relay Base URL — please start with https://.',
    errInvalidBaseUrlProtocol: 'Relay URL must use http:// or https://.',
    errRelayTestFailed: 'Relay connection test failed.',
    testGeminiOkJson: 'Connected — JSON response OK',
    testOpenaiOkSchema: 'Connected — strict JSON Schema OK',
    testOkGeneric: 'Connected (model responded)',
    testRelayDetected: 'Connected — detected capability: {mode}',
    testRelayGeneric: 'Connected (mode: {mode})',

    errAuth: '{provider} API key is invalid or unauthorized — check your key in Settings{suffix}',
    errRateLimit: '{provider} rate limit or quota exceeded{suffix}',
    errNotFound:
      '{provider} endpoint or model ID not found (the model may be deprecated or misspelled) — check or change the model ID{suffix}',
    errBadRequest: '{provider} rejected the request parameters{suffix}',
    errServer: '{provider} is temporarily unavailable (HTTP {status}) — please retry later{suffix}',
    errHttp: '{provider} request failed (HTTP {status}){suffix}',
    errAborted: 'Analysis canceled.',
    errTimeout: 'Request timed out after {sec}s — check your network or try another model.',
    errNetwork: 'Network error: {detail}',
    errNetworkFallback: 'Unable to reach provider endpoint',

    errGeminiParse: 'Gemini returned an unreadable response.',
    errGeminiBlocked: 'Image was blocked by Gemini safety filters ({reason}).',
    errGeminiNoCandidate: 'Gemini returned no valid candidates.',
    errGeminiFinishSafety: 'Blocked by Gemini safety or policy rules ({reason}).',
    errGeminiEmpty: 'Gemini returned empty text. Please retry.',

    errOpenaiParse: 'OpenAI returned an unreadable response.',
    errOpenaiFailed: 'OpenAI failed to process the request ({msg}).',
    errOpenaiUnknown: 'unknown error',
    errOpenaiRefusal: 'OpenAI safety policy refused this image ({reason}).',
    errOpenaiRestricted: 'content restricted',
    errOpenaiIncomplete: 'OpenAI response was incomplete ({reason}). Please retry.',
    errOpenaiEmpty: 'OpenAI returned empty content. Please retry.',

    errRelayParse: '{provider} returned an unreadable response.',
    errRelayNoChoice: '{provider} returned no valid choice.',
    errRelayRefusal: 'The model refused to analyze this image ({reason}).',
    errRelayContentFilter: 'Blocked by model safety content filter.',
    errRelayEmpty: '{provider} returned empty content. Please retry.',

    // Acquisition & preprocess & image header errors
    acqNotImage: 'Response is not an image ({ct})',
    acqEmptyData: 'Empty response body',
    acqNoRefererSupport: 'Missing page URL or DNR API unavailable',
    acqInvalidImageUrl: 'Invalid image URL',
    acqUnsupportedPageProtocol: 'Page protocol does not support Referer injection',
    acqNoSourceTab: 'Missing source tab info',
    acqPageExportFailed: 'Page element export failed',
    acqNoRect: 'Unable to determine element position',
    acqCrossOriginIframe: 'Element is inside a cross-origin iframe and cannot be cropped accurately',
    acqCaptureFailed: 'Screenshot capture failed',
    acqOutOfViewport: 'Target image is outside the visible viewport',
    acqCropFailed: 'Failed to crop screenshot',
    acqStageCanvas: 'Reading page canvas image…',
    acqStageBlob: 'Reading temporary image from page…',
    acqStageDirect: 'Fetching original image…',
    acqStageAlt: 'Trying alternate image URL ({idx}/{total})…',
    acqStageReferer: 'Hotlink protection detected, retrying with Referer…',
    acqStageContentExport: 'Exporting image directly from page…',
    acqStageScreenshot: 'Direct access blocked, capturing visible region…',
    acqAttemptCanvas: 'Canvas export ({reason})',
    acqAttemptDataUrl: 'Data URL decode ({reason})',
    acqAttemptBlob: 'Page Blob export ({reason})',
    acqAttemptDirect: 'Direct fetch ({reason})',
    acqAttemptReferer: 'Referer fetch ({reason})',
    acqAttemptContent: 'Page canvas export ({reason})',
    acqAttemptScreenshot: 'Visible tab crop ({reason})',
    acqAllFailed:
      'Unable to fetch this web image. Drag the image into the side panel or press ⌘V / Ctrl+V to paste a screenshot.',
    swCaptureFailed: 'Unable to capture the current tab',

    prepEmptyFile: 'Image file is empty.',
    prepTooLargeBytes: 'Image exceeds the 60 MiB limit. Please compress it first.',
    prepTooLargePixels:
      'Image dimensions ({w} × {h}) exceed the 100 MP / 32,768 px limit. Please resize it first.',
    prepCanvasFailed: 'Browser failed to create an offscreen canvas for image processing.',
    prepReencodeFailed: 'Failed to re-encode image. Please try another image.',

    hdrIncomplete: 'Image data is incomplete or unsupported.',
    hdrHeicUnsupported: 'HEIC / HEIF is not supported yet. Please convert to JPG, PNG, or WebP first.',
    hdrPngCorrupt: 'Corrupted PNG header.',
    hdrPngIncomplete: 'Incomplete PNG file.',
    hdrWebpCorrupt: 'Corrupted WebP (VP8) frame header.',
    hdrWebpNoDims: 'Unable to parse WebP dimensions.',
    hdrGifCorrupt: 'Corrupted GIF header.',
    hdrJpegInvalidDims: 'Invalid JPEG dimensions.',
    hdrJpegNoDims: 'Unable to parse JPEG dimensions; file may be incomplete.',
    hdrTiffUnsupported: 'TIFF format is not supported yet. Please convert to JPG or PNG first.',
    hdrUnsupportedFormat: 'Unsupported image format. Please use JPEG, PNG, WebP, AVIF, or GIF.',
  },
};

export function normalizeUiLanguage(mode) {
  if (mode === 'zh' || mode === 'en' || mode === 'auto') return mode;
  return 'auto';
}

export function detectBrowserUiLanguage() {
  try {
    const chromeLang =
      typeof chrome !== 'undefined' && typeof chrome.i18n?.getUILanguage === 'function'
        ? chrome.i18n.getUILanguage()
        : '';
    const navLang = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    const raw = String(chromeLang || navLang || 'en').toLowerCase();
    return raw.startsWith('zh') ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export function resolveUiLanguage(mode = 'auto') {
  const normalized = normalizeUiLanguage(mode);
  if (normalized === 'zh' || normalized === 'en') return normalized;
  return detectBrowserUiLanguage();
}

let activeUiLang = null;

export function getUiLanguage() {
  if (activeUiLang === 'zh' || activeUiLang === 'en') return activeUiLang;
  return detectBrowserUiLanguage();
}

export function setUiLanguage(mode = 'auto') {
  activeUiLang = resolveUiLanguage(mode);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = activeUiLang === 'zh' ? 'zh-CN' : 'en';
  }
  return activeUiLang;
}

export function t(key, vars) {
  const lang = getUiLanguage();
  const dict = MESSAGES[lang] || MESSAGES.en;
  let str = dict[key] ?? MESSAGES.en[key] ?? key;
  if (vars && typeof vars === 'object') {
    str = str.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) =>
      vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
    );
  }
  return str;
}

export function formatErrorSuffix(detail) {
  if (!detail) return '';
  return getUiLanguage() === 'zh' ? `（${detail}）` : ` (${detail})`;
}

/**
 * Apply static data-i18n* attributes across a DOM tree (100% CSP/XSS safe, never uses innerHTML).
 */
export function applyI18nToDocument(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.dataset?.i18n || el.getAttribute?.('data-i18n');
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    const key = el.dataset?.i18nTitle || el.getAttribute?.('data-i18n-title');
    if (key) el.title = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-aria]')) {
    const key = el.dataset?.i18nAria || el.getAttribute?.('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key));
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    const key = el.dataset?.i18nPlaceholder || el.getAttribute?.('data-i18n-placeholder');
    if (key) el.placeholder = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-alt]')) {
    const key = el.dataset?.i18nAlt || el.getAttribute?.('data-i18n-alt');
    if (key) el.alt = t(key);
  }
}
