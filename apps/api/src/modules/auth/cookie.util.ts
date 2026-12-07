import { timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'ptabc_session';
export const CSRF_COOKIE_NAME = 'ptabc_csrf';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }

  return cookies;
}

export function extractSessionJwtFromRequest(req: Request | undefined): string | null {
  if (!req) {
    return null;
  }
  const cookies = parseCookieHeader(req.headers?.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export function isSecureCookieRequest(req: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') {
    return true;
  }
  if (process.env.COOKIE_SECURE === 'false') {
    return false;
  }
  const proto = req.headers['x-forwarded-proto'];
  const forwardedHttps =
    typeof proto === 'string' && proto.split(',')[0]?.trim().toLowerCase() === 'https';
  return Boolean(req.secure || forwardedHttps);
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_EXEMPT_PATHS = new Set(['/api/v1/auth/login', '/api/v1/auth/logout']);

/**
 * Proteksi CSRF (double-submit cookie) untuk request mutasi berbasis cookie HttpOnly.
 * Request dengan Authorization: Bearer (integrasi/API test) tidak bergantung pada cookie browser.
 */
export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const pathOnly = (req.originalUrl || req.url || '').split('?')[0] ?? '';
  if (CSRF_EXEMPT_PATHS.has(pathOnly)) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  if (!sessionCookie) {
    next();
    return;
  }

  const csrfCookie = cookies[CSRF_COOKIE_NAME];
  const rawCsrfHeader = req.headers['x-csrf-token'];
  const csrfHeader = Array.isArray(rawCsrfHeader) ? rawCsrfHeader[0] : rawCsrfHeader;

  if (!csrfCookie || !csrfHeader || !safeStringEqual(csrfCookie, csrfHeader)) {
    res.status(403).json({
      status: 'error',
      statusCode: 403,
      error: 'CSRF_TOKEN_INVALID',
      message: 'Token CSRF tidak valid atau tidak disertakan.',
      details: [],
      timestamp: new Date().toISOString(),
    });
    return;
  }

  next();
}
