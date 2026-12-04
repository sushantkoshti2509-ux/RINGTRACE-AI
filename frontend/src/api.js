// Central API configuration for RINGTRACE AI Frontend
// Provides high-performance in-memory caching and safe in-flight deduplication
// with automatic cache invalidation on mutations.

export const API_BASE =
  typeof window !== 'undefined' && (window.location.port === '5173' || window.location.port === '3000')
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : '';

const memoryCache = new Map();
const inFlightRequests = new Map();
const CACHE_TTL_MS = 90000; // 90 seconds in-memory cache

function buildCachedResponse(data, status = 200, headersObj = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headersObj),
    json: async () => JSON.parse(JSON.stringify(data)),
    text: async () => JSON.stringify(data),
    clone: () => buildCachedResponse(data, status, headersObj),
  };
}

export const apiFetch = async (url, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  const fullUrl = url.startsWith('http') ? url : `${API_BASE}${url}`;

  // Only GET requests participate in deduplication and caching
  if (method === 'GET' && !options.noCache) {
    const cached = memoryCache.get(fullUrl);
    const now = Date.now();

    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return buildCachedResponse(cached.data, 200, cached.headers || {});
    }

    // Read body once inside the shared promise so concurrent callers (e.g. StrictMode double-mount)
    // never collide on "body stream already read".
    let sharedPromise = inFlightRequests.get(fullUrl);
    if (!sharedPromise) {
      const { noCache, ...fetchOptions } = options;
      sharedPromise = (async () => {
        try {
          const res = await fetch(fullUrl, fetchOptions);
          const headersObj = Object.fromEntries(res.headers.entries());
          const rawText = await res.text();
          let parsedData = null;
          try {
            parsedData = rawText ? JSON.parse(rawText) : null;
          } catch (_) {
            parsedData = null;
          }
          if (res.ok && parsedData !== null) {
            memoryCache.set(fullUrl, {
              timestamp: Date.now(),
              data: parsedData,
              headers: headersObj,
            });
          }
          return { ok: res.ok, status: res.status, headersObj, parsedData, rawText };
        } finally {
          inFlightRequests.delete(fullUrl);
        }
      })();
      inFlightRequests.set(fullUrl, sharedPromise);
    }

    const result = await sharedPromise;
    if (result.parsedData !== null) {
      return buildCachedResponse(result.parsedData, result.status, result.headersObj);
    }
    return {
      ok: result.ok,
      status: result.status,
      headers: new Headers(result.headersObj),
      json: async () => JSON.parse(result.rawText || '{}'),
      text: async () => result.rawText,
      clone: () => buildCachedResponse(result.rawText, result.status, result.headersObj),
    };
  }

  // Strip custom noCache flag before passing to native fetch
  const { noCache, ...fetchOptions } = options;
  const res = await fetch(fullUrl, fetchOptions);

  // Invalidate cached GET responses after any state-changing mutation
  if (method !== 'GET' && res.ok) {
    memoryCache.clear();
  }

  return res;
};

export default apiFetch;
