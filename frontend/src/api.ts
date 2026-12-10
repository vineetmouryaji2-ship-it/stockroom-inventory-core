export const API_URL: string = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const KEY = 'stockroom_token';

export const getToken = () => localStorage.getItem(KEY) || '';
export const setToken = (token: string) => (token ? localStorage.setItem(KEY, token) : localStorage.removeItem(KEY));

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the API. Make sure the backend is running.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && getToken()) window.dispatchEvent(new Event('stockroom:unauthorised'));
    throw new ApiError(data.error || 'Request failed', res.status, data.details);
  }
  return data as T;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const d = Array.isArray(e.details) ? ` (${e.details.slice(0, 6).join('; ')}${e.details.length > 6 ? '; ...' : ''})` : '';
    return e.message + d;
  }
  return e instanceof Error ? e.message : 'Something went wrong';
}
