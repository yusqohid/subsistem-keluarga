import { UserRole } from '@pt-abc/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
const TOKEN_STORAGE_KEY = 'ptabc_token';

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

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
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
  const token = getStoredToken();

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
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

export function logout(): void {
  clearStoredToken();
}
