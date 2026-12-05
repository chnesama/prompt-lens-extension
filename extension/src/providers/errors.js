export class ProviderError extends Error {
  /**
   * @param {string} message User-facing Chinese message
   * @param {object} [opts]
   * @param {string} [opts.code]
   * @param {number} [opts.status]
   * @param {string} [opts.rawDetail]
   * @param {boolean} [opts.retryable]
   */
  constructor(message, opts = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = opts.code || 'PROVIDER_ERROR';
    this.status = opts.status || 0;
    this.rawDetail = opts.rawDetail || '';
    this.retryable = opts.retryable !== false;
  }
}

export function extractErrorMessage(payload, fallbackText = '') {
  if (payload && typeof payload === 'object') {
    if (typeof payload.error === 'string') return payload.error;
    if (payload.error && typeof payload.error.message === 'string') return payload.error.message;
    if (typeof payload.message === 'string') return payload.message;
  }
  return String(fallbackText || '').trim().slice(0, 320);
}

export function mapHttpError(status, payload, rawText, providerName) {
  const detail = extractErrorMessage(payload, rawText);
  const suffix = detail ? `（${detail}）` : '';

  if (status === 401 || status === 403) {
    return new ProviderError(
      `${providerName} API 密钥无效或无权限，请检查设置页中的密钥${suffix}`,
      { code: 'AUTH_ERROR', status, rawDetail: detail, retryable: false }
    );
  }
  if (status === 429) {
    return new ProviderError(
      `${providerName} 触发限流或额度不足${suffix}`,
      { code: 'RATE_LIMIT', status, rawDetail: detail, retryable: true }
    );
  }
  if (status === 404) {
    return new ProviderError(
      `${providerName} 接口地址或模型 ID 不存在（模型可能已下线或名称有误），请检查或更换模型 ID${suffix}`,
      { code: 'NOT_FOUND', status, rawDetail: detail, retryable: false }
    );
  }
  if (status === 400 || status === 422) {
    return new ProviderError(
      `${providerName} 请求参数被拒绝${suffix}`,
      { code: 'BAD_REQUEST', status, rawDetail: detail, retryable: false }
    );
  }
  if (status >= 500) {
    return new ProviderError(
      `${providerName} 服务暂时不可用（HTTP ${status}），请稍后重试${suffix}`,
      { code: 'SERVER_ERROR', status, rawDetail: detail, retryable: true }
    );
  }
  return new ProviderError(
    `${providerName} 请求失败（HTTP ${status}）${suffix}`,
    { code: 'HTTP_ERROR', status, rawDetail: detail, retryable: true }
  );
}

export async function fetchWithTimeout(url, options, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new ProviderError('已取消本次分析。', { code: 'ABORTED', retryable: false });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new ProviderError(
        `请求超过 ${Math.round(timeoutMs / 1000)} 秒未响应，请检查网络或切换模型重试。`,
        { code: 'TIMEOUT', retryable: true }
      );
    }
    if (externalSignal?.aborted || err?.name === 'AbortError') {
      throw new ProviderError('已取消本次分析。', { code: 'ABORTED', retryable: false });
    }
    throw new ProviderError(
      `网络连接失败：${err?.message || '无法连接到服务商接口'}`,
      { code: 'NETWORK_ERROR', rawDetail: err?.message || '', retryable: true }
    );
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function safeParseResponseJson(response) {
  const text = await response.text();
  try {
    return { data: JSON.parse(text), text };
  } catch {
    return { data: null, text };
  }
}
