export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
).replace(/\/+$/, '');

export const TOKEN_STORAGE_KEY = 'packguard_access_token';

/**
 * Resolves artwork image URLs cleanly whether the backend returns a relative
 * path (/uploads/...) or an absolute URL (https://...).
 */
export function resolveAssetUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const normalized = url.startsWith('/') ? url : `/${url}`;
  return `${API_BASE_URL}${normalized}`;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

function buildErrorMessage(data, fallbackStatus) {
  if (!data) return `Request failed (HTTP ${fallbackStatus})`;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join('; ');
  }
  if (typeof data.message === 'string') return data.message;
  return `Request failed (HTTP ${fallbackStatus})`;
}

export async function apiFetch(path, options = {}) {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && unauthorizedHandler && !options.skipAuthRedirect) {
    unauthorizedHandler();
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    throw new ApiError(buildErrorMessage(data, response.status), response.status, data);
  }

  return data;
}

/**
 * Authenticated CSV download via fetch + Blob so JWT headers are attached cleanly.
 */
export async function downloadAuthenticatedCsv(path, fallbackFilename) {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, { headers });

  if (response.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ApiError(errText || `Export failed (HTTP ${response.status})`, response.status, null);
  }

  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
  return filename;
}

export const api = {
  login: (email, password) =>
    apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthRedirect: true,
    }),
  me: () => apiFetch('/api/auth/me', { skipAuthRedirect: true }),
  listProducts: () => apiFetch('/api/products'),
  listArtworks: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.waiting_on_role) qs.set('waiting_on_role', params.waiting_on_role);
    if (params.my_turn) qs.set('my_turn', 'true');
    const query = qs.toString();
    return apiFetch(`/api/artworks${query ? `?${query}` : ''}`);
  },
  getArtworkDetail: (code) => apiFetch(`/api/artworks/${encodeURIComponent(code)}`),
  uploadArtwork: (formData) =>
    apiFetch('/api/artworks/upload', {
      method: 'POST',
      body: formData,
    }),
  approveVersion: (versionId, comment) =>
    apiFetch(`/api/versions/${versionId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comment: comment || null }),
    }),
  rejectVersion: (versionId, comment) =>
    apiFetch(`/api/versions/${versionId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),
  recheckVersion: (versionId) =>
    apiFetch(`/api/versions/${versionId}/recheck`, {
      method: 'POST',
    }),
  exportAllCsv: () => downloadAuthenticatedCsv('/api/artworks/export-csv', 'check_results.csv'),
  exportVersionCsv: (versionId, code, versionNum) =>
    downloadAuthenticatedCsv(
      `/api/versions/${versionId}/report.csv`,
      `${code}_v${versionNum}_report.csv`,
    ),
  verifyAudit: () => apiFetch('/api/audit/verify'),
  listAuditLogs: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.entity_type) qs.set('entity_type', params.entity_type);
    if (params.entity_id) qs.set('entity_id', params.entity_id);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.order) qs.set('order', params.order);
    const query = qs.toString();
    return apiFetch(`/api/audit${query ? `?${query}` : ''}`);
  },
};
