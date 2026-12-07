import { UserRole } from '@pt-abc/shared';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
const CSRF_COOKIE_NAME = 'ptabc_csrf';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CurrentUser {
  sub: number;
  username: string;
  role: UserRole;
  idPegawai: number | null;
}

interface NestErrorPayload {
  statusCode?: number;
  message?: string | string[];
  error?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getCsrfTokenFromCookie(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const part of cookies) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === CSRF_COOKIE_NAME) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function getDefaultRouteForRole(role: UserRole): string {
  if (role === UserRole.HRD || role === UserRole.PIMPINAN) {
    return '/hrd';
  }
  if (role === UserRole.ADMIN) {
    return '/admin';
  }
  return '/';
}

function extractErrorMessage(rawBody: string, status: number): { message: string; details?: unknown } {
  if (!rawBody) {
    return { message: `Permintaan gagal dengan status ${status}.` };
  }

  try {
    const parsed = JSON.parse(rawBody) as NestErrorPayload;
    if (Array.isArray(parsed.message)) {
      const joined = parsed.message.filter((item) => typeof item === 'string').join(', ');
      return {
        message: joined || `Permintaan gagal dengan status ${status}.`,
        details: parsed,
      };
    }
    if (typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
      return { message: parsed.message, details: parsed };
    }
    if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
      return { message: parsed.error, details: parsed };
    }
    return { message: `Permintaan gagal dengan status ${status}.`, details: parsed };
  } catch {
    return { message: rawBody };
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (MUTATING_METHODS.has(method)) {
    const csrf = getCsrfTokenFromCookie();
    if (csrf && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    const rawBody = await response.text();
    const { message, details } = extractErrorMessage(rawBody, response.status);
    throw new ApiError(response.status, message, details);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  return apiFetch<CurrentUser>('/auth/me');
}

export async function logout(): Promise<void> {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch {
    // Tetap bersihkan state klien meskipun server tidak merespons
  }
}
