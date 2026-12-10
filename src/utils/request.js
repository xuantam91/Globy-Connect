export const QR_LOAD_OPTIONS = Object.freeze({ timeoutMs: 45000, retries: 1, totalTimeoutMs: 60000 });

async function requestAttempt(url, { signal, timeoutMs, ...options }) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({ success: false, message: 'Không tải được dữ liệu từ máy chủ. Vui lòng thử lại.' }));
    if (!response.ok || !data.success) {
      const error = new Error(typeof data.detail === 'string' ? data.detail : data.message || 'Không tải được dữ liệu. Vui lòng thử lại.');
      error.retryable = [502, 503, 504].includes(response.status);
      throw error;
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      const timeout = new Error('Kết nối mất quá nhiều thời gian. Vui lòng thử lại.');
      timeout.retryable = true;
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function waitForRetry(signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, 500);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function requestJson(url, { signal, timeoutMs = 15000, retries = 0, totalTimeoutMs = timeoutMs, ...options } = {}) {
  const isRead = ['GET', 'HEAD'].includes((options.method || 'GET').toUpperCase());
  const maxRetries = isRead ? retries : 0;
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const remaining = totalTimeoutMs - (Date.now() - started);
      if (remaining <= 0) throw new Error('Kết nối mất quá nhiều thời gian. Vui lòng thử lại.');
      return await requestAttempt(url, { ...options, signal, timeoutMs: Math.min(timeoutMs, remaining) });
    } catch (error) {
      if (signal?.aborted || attempt >= maxRetries || !(error.retryable || error instanceof TypeError)) throw error;
      await waitForRetry(signal);
    }
  }
}
