import crypto from 'crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { sanitizeDbError, type AppDatabase } from '../db/index.ts';
import * as schema from '../db/schema.ts';

export const SESSION_COOKIE_NAME = 'sr_admin_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthenticatedAdminRequest extends Request {
  adminUser?: {
    id: string;
    username: string;
    email: string;
  };
  adminSession?: {
    id: string;
    csrfToken: string;
    expiresAt: number;
  };
}

let processFallbackSessionSecret: string | null = null;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!processFallbackSessionSecret) {
    processFallbackSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return processFallbackSessionSecret;
}

export function hashToken(rawToken: string): string {
  const secret = getSessionSecret();
  return crypto
    .createHash('sha256')
    .update(`${secret}:${rawToken}`)
    .digest('hex');
}

export async function createAdminSession(
  db: AppDatabase,
  adminUserId: string,
  req: Request
): Promise<{ rawToken: string; csrfToken: string; expiresAt: number }> {
  const now = Date.now();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = now + SESSION_TTL_MS;

  try {
    await db.insert(schema.sessions).values({
      id: crypto.randomUUID(),
      tokenHash,
      adminUserId,
      csrfToken,
      expiresAt,
      userAgent: (req.headers['user-agent'] || '').slice(0, 256) || null,
      ipAddress: (req.ip || '').slice(0, 64) || null,
      createdAt: now,
    });
  } catch (error) {
    throw sanitizeDbError(error, 'createAdminSession');
  }

  return { rawToken, csrfToken, expiresAt };
}

export function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return false;
}

export function setSessionCookie(
  res: Response,
  rawToken: string,
  req: Request
): void {
  const useSecure = isSecureRequest(req);
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: useSecure ? 'none' : 'lax',
    secure: useSecure,
    partitioned: useSecure,
    path: '/',
    maxAge: SESSION_TTL_MS,
  } as CookieOptions);
}

export function clearSessionCookie(res: Response, req: Request): void {
  const useSecure = isSecureRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: useSecure ? 'none' : 'lax',
    secure: useSecure,
    partitioned: useSecure,
    path: '/',
  } as CookieOptions);
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAllowedHosts(req: Request): Set<string> {
  const allowed = new Set<string>();
  const directHost = req.headers.host?.trim().toLowerCase();
  if (directHost) {
    allowed.add(directHost);
  }

  const trustProxy = Boolean(req.app?.get('trust proxy'));
  const forwardedHostHeader = req.headers['x-forwarded-host'];
  if (trustProxy && typeof forwardedHostHeader === 'string') {
    const firstForwarded = forwardedHostHeader.split(',')[0]?.trim().toLowerCase();
    if (firstForwarded) {
      allowed.add(firstForwarded);
    }
  }

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // Ignore invalid optional APP_URL
    }
  }

  return allowed;
}

export function requireAdminAuth(db: AppDatabase) {
  return async (
    req: AuthenticatedAdminRequest,
    res: Response,
    next: NextFunction
  ) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      console.warn('[auth] Rejected request without session cookie:', {
        method: req.method,
        path: req.path,
      });
      res.status(401).json({
        error: 'Session expired — please log in again.',
        code: 'SESSION_EXPIRED',
      });
      return;
    }

    try {
      const tokenHash = hashToken(rawToken);
      const [session] = await db
        .select()
        .from(schema.sessions)
        .where(eq(schema.sessions.tokenHash, tokenHash));

      if (!session) {
        console.warn('[auth] Rejected request with unknown session cookie:', {
          method: req.method,
          path: req.path,
        });
        res.status(401).json({
          error: 'Session expired — please log in again.',
          code: 'SESSION_EXPIRED',
        });
        return;
      }

      if (session.expiresAt <= Date.now()) {
        await db
          .delete(schema.sessions)
          .where(eq(schema.sessions.id, session.id));
        clearSessionCookie(res, req);
        console.warn('[auth] Rejected expired session:', {
          method: req.method,
          path: req.path,
        });
        res.status(401).json({
          error: 'Session expired — please log in again.',
          code: 'SESSION_EXPIRED',
        });
        return;
      }

      const [adminUser] = await db
        .select({
          id: schema.adminUsers.id,
          username: schema.adminUsers.username,
          email: schema.adminUsers.email,
        })
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, session.adminUserId));

      if (!adminUser) {
        res.status(401).json({
          error: 'Session expired — please log in again.',
          code: 'SESSION_EXPIRED',
        });
        return;
      }

      // Enforce CSRF token & same-origin check on state-changing requests
      const method = req.method.toUpperCase();
      if (
        method === 'POST' ||
        method === 'PUT' ||
        method === 'PATCH' ||
        method === 'DELETE'
      ) {
        const origin = req.headers.origin;
        const allowedHosts = getAllowedHosts(req);
        if (origin && allowedHosts.size > 0) {
          try {
            const originHost = new URL(origin).host.toLowerCase();
            if (!allowedHosts.has(originHost)) {
              console.warn('[auth] Blocked cross-origin state-changing request:', {
                method: req.method,
                path: req.path,
                originHost,
                allowedHosts: Array.from(allowedHosts),
              });
              res.status(403).json({
                error:
                  'Cross-origin request rejected — please reload the admin dashboard from the application URL.',
                code: 'ORIGIN_MISMATCH',
              });
              return;
            }
          } catch {
            console.warn('[auth] Blocked request with malformed Origin header:', {
              method: req.method,
              path: req.path,
            });
            res.status(403).json({
              error: 'Invalid Origin header.',
              code: 'ORIGIN_INVALID',
            });
            return;
          }
        }

        const providedCsrf = req.headers['x-csrf-token'];
        if (
          typeof providedCsrf !== 'string' ||
          !constantTimeEquals(providedCsrf, session.csrfToken)
        ) {
          console.warn('[auth] Blocked request with invalid or missing CSRF token:', {
            method: req.method,
            path: req.path,
            hasHeader: typeof providedCsrf === 'string' && providedCsrf.length > 0,
          });
          res.status(403).json({
            error:
              'CSRF validation failed — please refresh the admin session and try again.',
            code: 'CSRF_INVALID',
          });
          return;
        }
      }

      req.adminUser = adminUser;
      req.adminSession = {
        id: session.id,
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      };
      next();
    } catch (error) {
      console.error('[auth] Database error while verifying session:', error);
      res.status(503).json({
        error: 'Authentication service temporarily unavailable. Please try again shortly.',
      });
    }
  };
}
