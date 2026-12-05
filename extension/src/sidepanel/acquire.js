import { MESSAGE_TYPES } from '../shared/constants.js';

let dnrRuleCounter = 20000;

function isImageContentType(contentType) {
  if (!contentType) return true; // Some CDNs omit content-type; header parser will validate bytes
  const lower = contentType.toLowerCase();
  if (lower.startsWith('image/')) return true;
  if (lower.includes('octet-stream')) return true;
  return false;
}

export async function dataUrlToBlob(dataUrl) {
  const resp = await fetch(dataUrl);
  return resp.blob();
}

/**
 * Fetch image directly from the extension context (Layer A).
 */
async function fetchDirect(url, signal) {
  const resp = await fetch(url, { credentials: 'omit', signal });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const ct = resp.headers.get('content-type') || '';
  if (!isImageContentType(ct)) {
    throw new Error(`返回内容不是图片（${ct.split(';')[0]}）`);
  }
  const blob = await resp.blob();
  if (!blob.size) throw new Error('返回数据为空');
  return blob;
}

/**
 * Fetch image with a temporary declarativeNetRequest session rule setting Referer (Layer B).
 * Rule is scoped strictly to this extension's own initiatorDomain and removed in finally.
 */
async function fetchWithReferer(url, pageUrl, signal) {
  if (!pageUrl || !chrome.declarativeNetRequest?.updateSessionRules) {
    throw new Error('缺少来源页面地址或不支持 DNR 规则');
  }

  let parsedUrl;
  let parsedPageUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('图片地址无效');
  }
  try {
    parsedPageUrl = new URL(pageUrl);
    if (parsedPageUrl.protocol !== 'http:' && parsedPageUrl.protocol !== 'https:') {
      throw new Error('非网页来源协议');
    }
  } catch {
    throw new Error('来源页面地址不支持 Referer 补全');
  }

  // Strip DNR special wildcard characters from urlFilter and match host + pathname safely.
  const safePath = parsedUrl.pathname.replace(/[|^*]/g, '');
  const urlFilter = `||${parsedUrl.host}${safePath}`;
  const ruleId = ++dnrRuleCounter;
  if (dnrRuleCounter > 99000) dnrRuleCounter = 20000;

  const rule = {
    id: ruleId,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        {
          header: 'Referer',
          operation: 'set',
          value: parsedPageUrl.href,
        },
      ],
    },
    condition: {
      urlFilter,
      initiatorDomains: [chrome.runtime.id],
      resourceTypes: ['xmlhttprequest', 'other', 'image'],
    },
  };

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [rule],
    removeRuleIds: [ruleId],
  });

  try {
    const resp = await fetch(url, { credentials: 'include', signal });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const ct = resp.headers.get('content-type') || '';
    if (!isImageContentType(ct)) {
      throw new Error(`返回内容不是图片（${ct.split(';')[0]}）`);
    }
    const blob = await resp.blob();
    if (!blob.size) throw new Error('返回数据为空');
    return blob;
  } finally {
    await chrome.declarativeNetRequest
      .updateSessionRules({ removeRuleIds: [ruleId] })
      .catch(() => {});
  }
}

/**
 * Ask the content script to export pixels from the DOM element or same-origin fetch (Layer C).
 */
async function exportViaContentScript(task, targetUrl) {
  if (typeof task.tabId !== 'number') {
    throw new Error('缺少源标签页信息');
  }
  const sendOpts = typeof task.frameId === 'number' ? { frameId: task.frameId } : undefined;
  const res = await chrome.tabs.sendMessage(
    task.tabId,
    { type: MESSAGE_TYPES.EXPORT_ELEMENT_IMAGE, url: targetUrl || '' },
    sendOpts
  );
  if (!res?.ok || !res.dataUrl) {
    throw new Error(res?.reason || '页面导出失败');
  }
  return dataUrlToBlob(res.dataUrl);
}

/**
 * Capture visible tab screenshot and crop to the element bounding rect (Layer D).
 */
async function captureAndCrop(task) {
  if (!task.rect || task.rect.width < 8 || task.rect.height < 8) {
    throw new Error('无法确定元素在画面中的位置');
  }
  if (task.inCrossOriginFrame) {
    throw new Error('元素位于跨域 iframe 内，无法精确计算截图区域');
  }

  const res = await chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.CAPTURE_VISIBLE_TAB,
    windowId: task.windowId,
  });
  if (!res?.ok || !res.dataUrl) {
    throw new Error(res?.reason || '截图失败');
  }

  const fullBlob = await dataUrlToBlob(res.dataUrl);
  const bitmap = await createImageBitmap(fullBlob);
  const canvas = document.createElement('canvas');
  try {
    const dpr = task.dpr || 1;
    const sx = Math.max(0, Math.round(task.rect.left * dpr));
    const sy = Math.max(0, Math.round(task.rect.top * dpr));
    const ex = Math.min(bitmap.width, Math.round((task.rect.left + task.rect.width) * dpr));
    const ey = Math.min(bitmap.height, Math.round((task.rect.top + task.rect.height) * dpr));
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw < 12 || sh < 12) {
      throw new Error('目标图片不在当前可见视口内');
    }
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    const cropped = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!cropped) throw new Error('裁剪截图失败');
    return cropped;
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

/**
 * Acquire image bytes for a context-menu task using the 4-layer fallback chain:
 *  - direct dataUrl from canvas/svg/video
 *  - Layer A: direct fetch of candidate URLs
 *  - Layer B: DNR temporary Referer header fetch
 *  - Layer C: content-script element canvas export / same-origin fetch
 *  - Layer D: captureVisibleTab screenshot crop
 */
export async function acquireTaskImage(task, { signal, onStage } = {}) {
  const attempts = [];

  // 0. Already exported directly (e.g., <canvas>, inline <svg>, <video> frame)
  if (task.dataUrl) {
    onStage?.('acquiring', '正在读取页面画布图像…');
    try {
      const blob = await dataUrlToBlob(task.dataUrl);
      return {
        blob,
        sourceMethod: 'original',
        sourceLabel: task.kind === 'svg' ? '矢量渲染' : '原图',
        attempts,
      };
    } catch (err) {
      attempts.push(`直接画布数据（${err.message}）`);
    }
  }

  const urls = Array.isArray(task.urls) ? task.urls.filter(Boolean) : [];
  const httpUrls = urls.filter(u => /^https?:\/\//i.test(u));
  const localSchemeUrls = urls.filter(u => /^(data:|blob:)/i.test(u));

  // data: or blob: URLs go straight to data decode / Layer C
  for (const u of localSchemeUrls) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (u.startsWith('data:')) {
      try {
        const blob = await dataUrlToBlob(u);
        return { blob, sourceMethod: 'original', sourceLabel: '原图', attempts };
      } catch (err) {
        attempts.push(`Data URL 解码（${err.message}）`);
      }
    } else if (u.startsWith('blob:')) {
      onStage?.('acquiring', '正在从页面读取临时图像…');
      try {
        const blob = await exportViaContentScript(task, u);
        return { blob, sourceMethod: 'original', sourceLabel: '原图', attempts };
      } catch (err) {
        attempts.push(`页面 Blob 导出（${err.message}）`);
      }
    }
  }

  // Try HTTP(S) candidate URLs in priority order (Layer A -> Layer B)
  for (let idx = 0; idx < httpUrls.length; idx++) {
    const url = httpUrls[idx];
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // Layer A: Direct fetch
    onStage?.('acquiring', idx === 0 ? '正在获取原图…' : `正在尝试备选图片地址（${idx + 1}/${httpUrls.length}）…`);
    try {
      const blob = await fetchDirect(url, signal);
      return { blob, sourceMethod: 'original', sourceLabel: '原图', attempts };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      attempts.push(`直接下载（${err.message}）`);
    }

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // Layer B: Temporary DNR Referer header
    if (task.pageUrl) {
      onStage?.('acquiring', '遇到防盗链，正在补全来源重试…');
      try {
        const blob = await fetchWithReferer(url, task.pageUrl, signal);
        return { blob, sourceMethod: 'original', sourceLabel: '原图', attempts };
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        attempts.push(`补全 Referer 下载（${err.message}）`);
      }
    }
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Layer C: Content-script DOM canvas export / same-origin fetch
  onStage?.('acquiring', '正在尝试从网页画面导出原图…');
  try {
    const blob = await exportViaContentScript(task, httpUrls[0] || '');
    return { blob, sourceMethod: 'original', sourceLabel: '原图', attempts };
  } catch (err) {
    attempts.push(`页面画布导出（${err.message}）`);
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Layer D: Visible tab screenshot crop
  onStage?.('acquiring', '原图受限，正在截取可见画面区域…');
  try {
    const blob = await captureAndCrop(task);
    return {
      blob,
      sourceMethod: 'screenshot',
      sourceLabel: '截图',
      attempts,
    };
  } catch (err) {
    attempts.push(`可见区域截图（${err.message}）`);
  }

  const err = new Error('无法获取这张网页图片。可直接将图片拖入侧栏或按 ⌘V / Ctrl+V 粘贴截图。');
  err.attempts = attempts;
  throw err;
}
