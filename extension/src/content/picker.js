(() => {
  'use strict';

  if (window.__PROMPT_LENS_PICKER_INSTALLED__) return;
  window.__PROMPT_LENS_PICKER_INSTALLED__ = true;

  const MSG_RESOLVE = 'PL_RESOLVE_TARGET';
  const MSG_EXPORT = 'PL_EXPORT_ELEMENT_IMAGE';

  function isZhUi() {
    try {
      const lang =
        (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage?.()) ||
        navigator.language ||
        'en';
      return String(lang).toLowerCase().startsWith('zh');
    } catch {
      return false;
    }
  }
  const L = (zh, en) => (isZhUi() ? zh : en);

  let lastContext = null;
  let lastResolvedElement = null;
  let lastResolvedKind = null;

  // Capture phase so sites calling stopPropagation on contextmenu cannot hide clicks from us.
  document.addEventListener(
    'contextmenu',
    event => {
      lastContext = {
        x: event.clientX,
        y: event.clientY,
        target: event.target instanceof Element ? event.target : null,
        timestamp: Date.now(),
      };
    },
    true
  );

  function toAbsoluteUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('javascript:')) return '';
    try {
      return new URL(trimmed, document.baseURI).href;
    } catch {
      return '';
    }
  }

  function isPlaceholderUrl(url) {
    if (!url) return true;
    if (/^data:image\/(gif|svg\+xml);base64,/i.test(url) && url.length < 320) return true;
    if (/(?:^|[/_-])(blank|spacer|placeholder|pixel|transparent|1x1)\.(gif|png|svg)(\?|$)/i.test(url)) {
      return true;
    }
    return false;
  }

  function looksLikeDirectImageUrl(url) {
    if (!url) return false;
    try {
      const u = new URL(url, document.baseURI);
      return /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(u.pathname);
    } catch {
      return false;
    }
  }

  /**
   * Parse an HTML srcset string into scored candidates.
   */
  function parseSrcset(srcset) {
    if (!srcset || typeof srcset !== 'string') return [];
    const results = [];
    // Split carefully on commas that are followed by whitespace + URL (URLs themselves can contain commas, e.g. Cloudinary)
    const parts = srcset.trim().split(/,(?=\s*(?:https?:\/\/|\/\/|\/|\.|data:))/i);
    for (const part of parts) {
      const tokens = part.trim().split(/\s+/);
      if (!tokens[0]) continue;
      const url = toAbsoluteUrl(tokens[0]);
      if (!url || isPlaceholderUrl(url)) continue;
      const descriptor = tokens[1] || '1x';
      let score = 1000;
      const wMatch = descriptor.match(/^(\d+(?:\.\d+)?)w$/i);
      const xMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
      if (wMatch) {
        score = parseFloat(wMatch[1]);
      } else if (xMatch) {
        score = parseFloat(xMatch[1]) * 1200;
      }
      results.push({ url, score });
    }
    return results;
  }

  const LAZY_ATTRS = [
    'data-high-res-src',
    'data-zoom-image',
    'data-large-src',
    'data-original',
    'data-orig-src',
    'data-actualsrc',
    'data-raw-src',
    'data-full-src',
    'data-src',
    'data-lazy-src',
    'data-url',
  ];

  function collectImgCandidates(img) {
    const candidates = [];
    const add = (rawUrl, score) => {
      const url = toAbsoluteUrl(rawUrl);
      if (!url || isPlaceholderUrl(url)) return;
      candidates.push({ url, score });
    };

    // 1. Surrounding <a href> pointing directly to an image file (usually full-res lightbox image)
    const anchor = img.closest('a[href]');
    if (anchor) {
      const href = toAbsoluteUrl(anchor.getAttribute('href'));
      if (looksLikeDirectImageUrl(href)) {
        add(href, 100_000);
      }
    }

    // 2. <picture><source srcset>
    const picture = img.closest('picture');
    if (picture) {
      for (const source of picture.querySelectorAll('source[srcset]')) {
        const type = (source.getAttribute('type') || '').toLowerCase();
        // Slightly prefer JPEG/PNG/WebP over AVIF if equal width, but higher width always wins
        const typeBonus = type.includes('avif') ? -1 : 10;
        for (const c of parseSrcset(source.getAttribute('srcset'))) {
          candidates.push({ url: c.url, score: c.score + typeBonus });
        }
      }
    }

    // 3. img[srcset]
    for (const c of parseSrcset(img.getAttribute('srcset'))) {
      candidates.push({ url: c.url, score: c.score + 5 });
    }

    // 4. Lazy-load / high-res data-* attributes
    for (let i = 0; i < LAZY_ATTRS.length; i++) {
      const val = img.getAttribute(LAZY_ATTRS[i]);
      if (val) add(val, 2500 - i * 10);
    }

    // 5. currentSrc and src
    const naturalScore = Math.max(img.naturalWidth || 0, img.naturalHeight || 0, 800);
    if (img.currentSrc) add(img.currentSrc, naturalScore + 2);
    if (img.getAttribute('src')) add(img.getAttribute('src'), naturalScore);

    // Deduplicate preserving highest score
    const bestByUrl = new Map();
    for (const c of candidates) {
      const prev = bestByUrl.get(c.url);
      if (!prev || c.score > prev.score) bestByUrl.set(c.url, c);
    }
    return [...bestByUrl.values()].sort((a, b) => b.score - a.score).map(c => c.url);
  }

  function extractCssBackgroundUrls(el) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none') return [];
    const urls = [];
    const re = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
    let m;
    while ((m = re.exec(bg)) !== null) {
      const u = toAbsoluteUrl(m[2]);
      if (u && !isPlaceholderUrl(u)) urls.push(u);
    }
    return urls;
  }

  /**
   * Compute bounding rect relative to the top-level viewport (for captureVisibleTab cropping).
   */
  function getTopViewportRect(el) {
    const r = el.getBoundingClientRect();
    let left = r.left;
    let top = r.top;
    let inCrossOriginFrame = false;
    try {
      let win = window;
      while (win !== win.top) {
        const fe = win.frameElement;
        if (!fe) {
          inCrossOriginFrame = true;
          break;
        }
        const fr = fe.getBoundingClientRect();
        left += fr.left;
        top += fr.top;
        win = win.parent;
      }
    } catch {
      inCrossOriginFrame = true;
    }
    return {
      rect: {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      },
      inCrossOriginFrame,
    };
  }

  function isReasonableVisualSize(el) {
    const r = el.getBoundingClientRect();
    return r.width >= 24 && r.height >= 24;
  }

  function pickElementFromContext(x, y, target, fallbackSrcUrl) {
    // 1. Direct target is <img>
    if (target instanceof HTMLImageElement && isReasonableVisualSize(target)) {
      return { kind: 'img', el: target };
    }
    // 2. Direct target is <canvas>, <video>, or inside <svg>
    if (target instanceof HTMLCanvasElement && isReasonableVisualSize(target)) {
      return { kind: 'canvas', el: target };
    }
    if (target instanceof HTMLVideoElement && isReasonableVisualSize(target)) {
      return { kind: 'video', el: target };
    }
    if (target instanceof Element) {
      const svg = target.closest('svg');
      if (svg && isReasonableVisualSize(svg)) {
        // Check if there is a real <img> underneath first via elementsFromPoint
        const stack =
          Number.isFinite(x) && Number.isFinite(y) ? document.elementsFromPoint(x, y) : [];
        const imgUnder = stack.find(n => n instanceof HTMLImageElement && isReasonableVisualSize(n));
        if (imgUnder) return { kind: 'img', el: imgUnder };
        return { kind: 'svg', el: svg };
      }
    }

    // 3. Overlay / transparent shield (Pinterest, Xiaohongshu, Instagram, etc.)
    const stack =
      Number.isFinite(x) && Number.isFinite(y) ? document.elementsFromPoint(x, y) : [];

    // First pass: look for real <img> in the hit stack
    for (const node of stack) {
      if (node instanceof HTMLImageElement && isReasonableVisualSize(node)) {
        return { kind: 'img', el: node };
      }
    }

    // Second pass: look for <img> inside immediate children of the clicked wrapper
    if (target instanceof Element) {
      const nestedImgs = [...target.querySelectorAll('img')].filter(isReasonableVisualSize);
      if (nestedImgs.length === 1) {
        return { kind: 'img', el: nestedImgs[0] };
      }
      if (nestedImgs.length > 1) {
        const hit = nestedImgs.find(img => {
          const r = img.getBoundingClientRect();
          return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        });
        if (hit) return { kind: 'img', el: hit };
      }
    }

    // Third pass: <video>, <canvas>, background-image, <svg> in the hit stack
    for (const node of stack) {
      if (node instanceof HTMLVideoElement && isReasonableVisualSize(node)) {
        return { kind: 'video', el: node };
      }
      if (node instanceof HTMLCanvasElement && isReasonableVisualSize(node)) {
        return { kind: 'canvas', el: node };
      }
      if (node instanceof Element && isReasonableVisualSize(node)) {
        const bgUrls = extractCssBackgroundUrls(node);
        if (bgUrls.length > 0) {
          return { kind: 'bg', el: node, bgUrls };
        }
      }
      if (node instanceof SVGSVGElement && isReasonableVisualSize(node)) {
        return { kind: 'svg', el: node };
      }
    }

    // Fourth pass: match by contextMenu info.srcUrl
    if (fallbackSrcUrl) {
      const imgs = [...document.querySelectorAll('img')];
      const matched = imgs.find(
        img => img.currentSrc === fallbackSrcUrl || img.src === fallbackSrcUrl
      );
      if (matched) return { kind: 'img', el: matched };
    }

    return null;
  }

  function exportCanvasElement(canvas) {
    try {
      return { ok: true, dataUrl: canvas.toDataURL('image/png'), mime: 'image/png' };
    } catch (err) {
      return {
        ok: false,
        reason: L(`画布受跨域安全策略限制（${err.message}）`, `Canvas blocked by CORS (${err.message})`),
      };
    }
  }

  function exportVideoFrame(video) {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return { ok: false, reason: L('视频尚未加载画面帧', 'Video frame not loaded yet') };
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(video, 0, 0, w, h);
      const dataUrl = c.toDataURL('image/png');
      c.width = c.height = 0;
      return { ok: true, dataUrl, mime: 'image/png' };
    } catch (err) {
      return {
        ok: false,
        reason: L(`视频帧受跨域策略限制（${err.message}）`, `Video frame blocked by CORS (${err.message})`),
      };
    }
  }

  function exportImgElement(img) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return { ok: false, reason: L('图片尚未加载完成', 'Image has not finished loading') };
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = c.toDataURL('image/png');
      c.width = c.height = 0;
      return { ok: true, dataUrl, mime: 'image/png' };
    } catch (err) {
      return {
        ok: false,
        reason: L(
          `页面图片受跨域画布污染限制（${err.message}）`,
          `Page image tainted by CORS (${err.message})`
        ),
      };
    }
  }

  async function exportSvgElement(svg) {
    try {
      const clone = svg.cloneNode(true);
      const rect = svg.getBoundingClientRect();
      const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const w = Math.max(64, Math.round(rect.width * scale));
      const h = Math.max(64, Math.round(rect.height * scale));
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(w));
      clone.setAttribute('height', String(h));
      const xml = new XMLSerializer().serializeToString(clone);
      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(svgBlob);
      try {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error(L('SVG 栅格化失败', 'SVG rasterization failed')));
          img.src = blobUrl;
        });
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        c.width = c.height = 0;
        return { ok: true, dataUrl, mime: 'image/png' };
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch (err) {
      return {
        ok: false,
        reason: L(`SVG 导出失败（${err.message}）`, `SVG export failed (${err.message})`),
      };
    }
  }

  async function fetchSameOriginAsDataUrl(url) {
    try {
      const targetOrigin = new URL(url, document.baseURI).origin;
      if (targetOrigin !== location.origin) {
        return { ok: false, reason: L('非同源地址', 'Cross-origin URL') };
      }
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) return { ok: false, reason: `HTTP ${resp.status}` };
      const blob = await resp.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(L('FileReader 失败', 'FileReader failed')));
        reader.readAsDataURL(blob);
      });
      return { ok: true, dataUrl, mime: blob.type || '' };
    } catch (err) {
      return { ok: false, reason: err.message || L('同源获取失败', 'Same-origin fetch failed') };
    }
  }

  async function handleResolveTarget(msg) {
    const isFresh = lastContext && Date.now() - lastContext.timestamp < 15_000;
    const x = isFresh ? lastContext.x : undefined;
    const y = isFresh ? lastContext.y : undefined;
    const target = isFresh ? lastContext.target : null;

    const picked = pickElementFromContext(x, y, target, msg.srcUrl);
    lastResolvedElement = picked?.el || null;
    lastResolvedKind = picked?.kind || null;

    if (!picked) {
      // Fallback to browser contextMenus srcUrl if available
      if (msg.srcUrl && !isPlaceholderUrl(msg.srcUrl)) {
        return {
          found: true,
          kind: 'srcUrl',
          urls: [msg.srcUrl],
          dataUrl: null,
          alt: '',
          pageUrl: location.href,
          rect: null,
          inCrossOriginFrame: false,
          dpr: window.devicePixelRatio || 1,
        };
      }
      return { found: false, pageUrl: location.href };
    }

    const { el, kind } = picked;
    const { rect, inCrossOriginFrame } = getTopViewportRect(el);
    const dpr = window.devicePixelRatio || 1;
    const alt =
      (el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();

    if (kind === 'img') {
      const urls = collectImgCandidates(el);
      if (msg.srcUrl && !urls.includes(msg.srcUrl) && !isPlaceholderUrl(msg.srcUrl)) {
        urls.push(msg.srcUrl);
      }
      if (msg.linkUrl && looksLikeDirectImageUrl(msg.linkUrl) && !urls.includes(msg.linkUrl)) {
        urls.unshift(msg.linkUrl);
      }
      return {
        found: urls.length > 0 || (el.naturalWidth > 0 && el.naturalHeight > 0),
        kind: 'img',
        urls,
        dataUrl: null,
        alt,
        naturalWidth: el.naturalWidth || 0,
        naturalHeight: el.naturalHeight || 0,
        rect,
        inCrossOriginFrame,
        dpr,
        pageUrl: location.href,
      };
    }

    if (kind === 'bg') {
      return {
        found: picked.bgUrls.length > 0,
        kind: 'bg',
        urls: picked.bgUrls,
        dataUrl: null,
        alt,
        rect,
        inCrossOriginFrame,
        dpr,
        pageUrl: location.href,
      };
    }

    if (kind === 'canvas') {
      const exp = exportCanvasElement(el);
      return {
        found: true,
        kind: 'canvas',
        urls: [],
        dataUrl: exp.ok ? exp.dataUrl : null,
        exportError: exp.ok ? '' : exp.reason,
        alt,
        rect,
        inCrossOriginFrame,
        dpr,
        pageUrl: location.href,
      };
    }

    if (kind === 'video') {
      const poster = el.getAttribute('poster') ? toAbsoluteUrl(el.getAttribute('poster')) : '';
      const frame = exportVideoFrame(el);
      return {
        found: Boolean(frame.ok || poster),
        kind: 'video',
        urls: poster ? [poster] : [],
        dataUrl: frame.ok ? frame.dataUrl : null,
        alt,
        rect,
        inCrossOriginFrame,
        dpr,
        pageUrl: location.href,
      };
    }

    if (kind === 'svg') {
      const exp = await exportSvgElement(el);
      return {
        found: true,
        kind: 'svg',
        urls: [],
        dataUrl: exp.ok ? exp.dataUrl : null,
        exportError: exp.ok ? '' : exp.reason,
        alt,
        rect,
        inCrossOriginFrame,
        dpr,
        pageUrl: location.href,
      };
    }

    return { found: false, pageUrl: location.href };
  }

  async function handleExportElement(msg) {
    if (msg.url && (msg.url.startsWith('blob:') || msg.url.startsWith('data:'))) {
      try {
        const resp = await fetch(msg.url);
        const blob = await resp.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error(L('读取 blob 失败', 'Failed to read blob')));
          reader.readAsDataURL(blob);
        });
        return { ok: true, dataUrl, mime: blob.type || '' };
      } catch (err) {
        // continue to element export
      }
    }

    if (lastResolvedElement) {
      if (lastResolvedKind === 'img' && lastResolvedElement instanceof HTMLImageElement) {
        const exp = exportImgElement(lastResolvedElement);
        if (exp.ok) return exp;
      } else if (lastResolvedKind === 'canvas' && lastResolvedElement instanceof HTMLCanvasElement) {
        const exp = exportCanvasElement(lastResolvedElement);
        if (exp.ok) return exp;
      } else if (lastResolvedKind === 'video' && lastResolvedElement instanceof HTMLVideoElement) {
        const exp = exportVideoFrame(lastResolvedElement);
        if (exp.ok) return exp;
      } else if (lastResolvedKind === 'svg' && lastResolvedElement instanceof SVGSVGElement) {
        const exp = await exportSvgElement(lastResolvedElement);
        if (exp.ok) return exp;
      }
    }

    // Same-origin fetch fallback (carries page cookies & referrer cleanly)
    if (msg.url) {
      const sameOrigin = await fetchSameOriginAsDataUrl(msg.url);
      if (sameOrigin.ok) return sameOrigin;
    }

    return { ok: false, reason: L('页面元素无法直接导出像素数据', 'Element pixels cannot be exported directly') };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;
    if (message.type === MSG_RESOLVE) {
      handleResolveTarget(message)
        .then(sendResponse)
        .catch(err => sendResponse({ found: false, error: err?.message || L('解析目标失败', 'Failed to resolve target') }));
      return true;
    }
    if (message.type === MSG_EXPORT) {
      handleExportElement(message)
        .then(sendResponse)
        .catch(err => sendResponse({ ok: false, reason: err?.message || L('导出失败', 'Export failed') }));
      return true;
    }
    return false;
  });
})();
