import { getFirebaseIdToken } from './firebase';

let inMemoryToken = null;

export function setApiToken(token) {
  inMemoryToken = token || null;
}

export function getApiToken() {
  return inMemoryToken;
}

export function notifyGmpQuotaExceeded(detail) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('gmp-quota-exceeded', {
        detail: detail || {
          message: 'Google Maps API daily or per-minute demo quota has been reached.',
        },
      })
    );
  }
}

export async function apiRequest(path, options = {}) {
  const url = path.startsWith('/api/') ? path : `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    options.headers || {}
  );

  let token = inMemoryToken;
  if (!token) {
    token = await getFirebaseIdToken();
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const fetchOpts = {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
  };

  if (options.body !== undefined) {
    fetchOpts.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOpts);
  const contentType = res.headers.get('content-type') || '';

  if (options.rawResponse) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`);
    }
    return res;
  }

  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (res.status === 429 && url.includes('/maps/')) {
    notifyGmpQuotaExceeded({ status: 429, path: url });
  }

  if (!res.ok) {
    const errMsg =
      (data && (data.error || data.message)) ||
      (typeof data === 'string' ? data : `Request failed with status ${res.status}`);
    const error = new Error(errMsg);
    error.status = res.status;
    error.data = data;
    throw error;
  }

  return data;
}
