/**
 * HTTP client. The session lives in an HTTP-only cookie, so there is no token handling here:
 * requests simply go out with credentials.
 */
import axios, { AxiosError } from 'axios';

const origin = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const API_BASE = `${origin}/api`;
export const SOCKET_URL = origin || undefined; // same origin in development (Vite proxy) and single-server deployments

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors: Record<string, string>;
  details: Record<string, unknown>;

  constructor(message: string, status: number, code: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.fieldErrors = (details.fieldErrors as Record<string, string> | undefined) ?? {};
  }
}

export const http = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 30_000 });

/** Listeners that are told when the session is no longer valid (the app then shows the sign-in page). */
const sessionListeners = new Set<() => void>();
export function onSessionExpired(listener: () => void) {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

http.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: { message?: string; code?: string; details?: Record<string, unknown> } }>) => {
    if (error.response) {
      const body = error.response.data?.error;
      const status = error.response.status;
      const url = error.config?.url ?? '';
      if (status === 401 && !url.startsWith('/auth/')) sessionListeners.forEach((l) => l());
      // 502-504 without an answer of our API: the development proxy (or a reverse proxy) is up, the API is not.
      if (!body && status >= 502 && status <= 504) {
        return Promise.reject(new ApiError('The API server is not running. Look at the terminal where "npm run dev" runs: the [api] lines say why.', status, 'API_DOWN'));
      }
      return Promise.reject(new ApiError(body?.message ?? 'Something went wrong. Please try again.', status, body?.code ?? 'ERROR', body?.details ?? {}));
    }
    if (error.code === 'ECONNABORTED') return Promise.reject(new ApiError('The server took too long to answer. Please try again.', 0, 'TIMEOUT'));
    return Promise.reject(new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'NETWORK'));
  },
);

export const api = {
  get: async <T>(url: string, params?: Record<string, unknown>): Promise<T> => (await http.get<T>(url, { params })).data,
  post: async <T>(url: string, body?: unknown): Promise<T> => (await http.post<T>(url, body)).data,
  put: async <T>(url: string, body?: unknown): Promise<T> => (await http.put<T>(url, body)).data,
  patch: async <T>(url: string, body?: unknown): Promise<T> => (await http.patch<T>(url, body)).data,
  del: async <T>(url: string): Promise<T> => (await http.delete<T>(url)).data,
  upload: async <T>(url: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> =>
    (
      await http.post<T>(url, form, {
        timeout: 120_000,
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
        },
      })
    ).data,
};

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) {
    // The API keeps the sentence of the original application ("Member ID 5 is overloaded ..."); a name reads better.
    if (error.code === 'MEMBER_OVERLOADED' && typeof error.details.memberName === 'string' && typeof error.details.workload === 'number') {
      return `${error.details.memberName} is at ${error.details.workload.toFixed(1)}% workload. A person at 90% or more cannot receive another task.`;
    }
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Address of a file download / preview (the browser sends the session cookie itself). */
export const fileUrl = (orgId: number, fileId: number, kind: 'download' | 'preview' = 'download') => `${API_BASE}/orgs/${orgId}/files/${fileId}/${kind}`;
