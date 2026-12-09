import { MESSAGE_TYPES } from '../shared/constants.js';
import { t } from '../shared/i18n.js';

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
    throw new Error(t('acqNotImage', { ct: ct.split(';')[0] }));
  }
  const blob = await resp.blob();
  if (!blob.size) throw new Error(t('acqEmptyData'));
  return blob;
}

/**
 * Fetch image with a temporary declarativeNetRequest session rule setting Referer (Layer B).
 * Rule is scoped strictly to this extension's own initiatorDomain and removed in finally.
 */
async function fetchWithReferer(url, pageUrl, signal) {
  if (!pageUrl || !chrome.declarativeNetRequest?.updateSessionRules) {
    throw new Error(t('acqNoRefererSupport'));
  }

  let parsedUrl;
  let parsedPageUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(t('acqInvalidImageUrl'));
  }
  try {
    parsedPageUrl = new URL(pageUrl);
    if (parsedPageUrl.protocol !== 'http:' && parsedPageUrl.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new Error(t('acqUnsupportedPageProtocol'));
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
      throw new Error(t('acqNotImage', { ct: ct.split(';')[0] }));
    }
    const blob = await resp.blob();
    if (!blob.size) throw new Error(t('acqEmptyData'));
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
    throw new Error(t('acqNoSourceTab'));
  }
  const sendOpts = typeof task.frameId === 'number' ? { frameId: task.frameId } : undefined;
  const res = await chrome.tabs.sendMessage(
    task.tabId,
    { type: MESSAGE_TYPES.EXPORT_ELEMENT_IMAGE, url: targetUrl || '' },
    sendOpts
  );
  if (!res?.ok || !res.dataUrl) {
    throw new Error(res?.reason || t('acqPageExportFailed'));
  }
  return dataUrlToBlob(res.dataUrl);
}

/**
 * Capture visible tab screenshot and crop to the element bounding rect (Layer D).
 */
async function captureAndCrop(task) {
  if (!task.rect || task.rect.width < 8 || task.rect.height < 8) {
    throw new Error(t('acqNoRect'));
  }
  if (task.inCrossOriginFrame) {
    throw new Error(t('acqCrossOriginIframe'));
  }

  const res = await chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.CAPTURE_VISIBLE_TAB,
    windowId: task.windowId,
  });
  if (!res?.ok || !res.dataUrl) {
    throw new Error(res?.reason || t('acqCaptureFailed'));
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
      throw new Error(t('acqOutOfViewport'));
    }
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    const cropped = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!cropped) throw new Error(t('acqCropFailed'));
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
    onStage?.('acquiring', t('acqStageCanvas'));
    try {
      const blob = await dataUrlToBlob(task.dataUrl);
      const sourceLabelKey = task.kind === 'svg' ? 'sourceVector' : 'sourceOriginal';
      return {
        blob,
        sourceMethod: 'original',
        sourceLabelKey,
        sourceLabel: t(sourceLabelKey),
        attempts,
      };
    } catch (err) {
      attempts.push(t('acqAttemptCanvas', { reason: err.message }));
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
        return {
          blob,
          sourceMethod: 'original',
          sourceLabelKey: 'sourceOriginal',
          sourceLabel: t('sourceOriginal'),
          attempts,
        };
      } catch (err) {
        attempts.push(t('acqAttemptDataUrl', { reason: err.message }));
      }
    } else if (u.startsWith('blob:')) {
      onStage?.('acquiring', t('acqStageBlob'));
      try {
        const blob = await exportViaContentScript(task, u);
        return {
          blob,
          sourceMethod: 'original',
          sourceLabelKey: 'sourceOriginal',
          sourceLabel: t('sourceOriginal'),
          attempts,
        };
      } catch (err) {
        attempts.push(t('acqAttemptBlob', { reason: err.message }));
      }
    }
  }

  // Try HTTP(S) candidate URLs in priority order (Layer A -> Layer B)
  for (let idx = 0; idx < httpUrls.length; idx++) {
    const url = httpUrls[idx];
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // Layer A: Direct fetch
    onStage?.(
      'acquiring',
      idx === 0 ? t('acqStageDirect') : t('acqStageAlt', { idx: idx + 1, total: httpUrls.length })
    );
    try {
      const blob = await fetchDirect(url, signal);
      return {
        blob,
        sourceMethod: 'original',
        sourceLabelKey: 'sourceOriginal',
        sourceLabel: t('sourceOriginal'),
        attempts,
      };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      attempts.push(t('acqAttemptDirect', { reason: err.message }));
    }

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // Layer B: Temporary DNR Referer header
    if (task.pageUrl) {
      onStage?.('acquiring', t('acqStageReferer'));
      try {
        const blob = await fetchWithReferer(url, task.pageUrl, signal);
        return {
          blob,
          sourceMethod: 'original',
          sourceLabelKey: 'sourceOriginal',
          sourceLabel: t('sourceOriginal'),
          attempts,
        };
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        attempts.push(t('acqAttemptReferer', { reason: err.message }));
      }
    }
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Layer C: Content-script DOM canvas export / same-origin fetch
  onStage?.('acquiring', t('acqStageContentExport'));
  try {
    const blob = await exportViaContentScript(task, httpUrls[0] || '');
    return {
      blob,
      sourceMethod: 'original',
      sourceLabelKey: 'sourceOriginal',
      sourceLabel: t('sourceOriginal'),
      attempts,
    };
  } catch (err) {
    attempts.push(t('acqAttemptContent', { reason: err.message }));
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Layer D: Visible tab screenshot crop
  onStage?.('acquiring', t('acqStageScreenshot'));
  try {
    const blob = await captureAndCrop(task);
    return {
      blob,
      sourceMethod: 'screenshot',
      sourceLabelKey: 'sourceScreenshot',
      sourceLabel: t('sourceScreenshot'),
      attempts,
    };
  } catch (err) {
    attempts.push(t('acqAttemptScreenshot', { reason: err.message }));
  }

  const err = new Error(t('acqAllFailed'));
  err.attempts = attempts;
  throw err;
}
