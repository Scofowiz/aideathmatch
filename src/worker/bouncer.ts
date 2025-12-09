// =============================================================================
// DEATH MATCH - Bouncer Logic
// =============================================================================
// Detects which layer to serve based on:
// 1. Header injection (X-Sudo-Key)
// 2. Cookie-based session token
// 3. URL patterns
// =============================================================================

import type { HonoRequest } from 'hono';
import type { Env, Layer, SessionValidation, DeepSession } from '../types';

// -----------------------------------------------------------------------------
// Layer Detection
// -----------------------------------------------------------------------------
export async function detectLayer(req: HonoRequest, env: Env): Promise<Layer> {
  const url = new URL(req.url);
  const path = url.pathname;

  // Check for Deep layer header injection
  const sudoHeader = req.header('X-Sudo-Key');
  if (sudoHeader && sudoHeader === env.SUDO_KEY) {
    return 'deep';
  }

  // Check for Deep layer cookie
  const cookies = parseCookies(req.header('Cookie') || '');
  if (cookies['dm_session']) {
    const session = await validateSessionToken(cookies['dm_session'], env);
    if (session.valid) {
      return 'deep';
    }
  }

  // Check URL patterns
  if (path.startsWith('/deep') || path.startsWith('/api/deep')) {
    return 'deep';
  }

  if (path.startsWith('/api/economy')) {
    // Economy endpoints require deep layer access
    return 'deep';
  }

  // 404 paths go to gateway
  // (This is handled by the notFound handler, but we can pre-detect)

  // Default: Surface layer
  return 'surface';
}

// -----------------------------------------------------------------------------
// Session Validation
// -----------------------------------------------------------------------------
export async function validateSession(req: HonoRequest, env: Env): Promise<SessionValidation> {
  // Check header-based auth first (instant access for admins)
  const sudoHeader = req.header('X-Sudo-Key');
  if (sudoHeader && sudoHeader === env.SUDO_KEY) {
    return {
      valid: true,
      session: {
        token: 'sudo-admin',
        userId: 'admin',
        createdAt: Date.now(),
        expiresAt: Date.now() + 3600000, // 1 hour
        ip: req.header('CF-Connecting-IP') || 'unknown',
        userAgent: req.header('User-Agent') || 'unknown',
      },
    };
  }

  // Check Authorization header (Bearer token)
  const authHeader = req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    return validateSessionToken(token, env);
  }

  // Check cookie-based session
  const cookies = parseCookies(req.header('Cookie') || '');
  if (cookies['dm_session']) {
    return validateSessionToken(cookies['dm_session'], env);
  }

  return { valid: false, reason: 'No authentication provided' };
}

// -----------------------------------------------------------------------------
// Token Validation
// -----------------------------------------------------------------------------
async function validateSessionToken(token: string, env: Env): Promise<SessionValidation> {
  try {
    const sessionData = await env.SESSIONS.get(`session:${token}`, 'json');

    if (!sessionData) {
      return { valid: false, reason: 'Session not found' };
    }

    const session = sessionData as DeepSession;

    // Check expiration
    if (session.expiresAt < Date.now()) {
      // Clean up expired session
      await env.SESSIONS.delete(`session:${token}`);
      return { valid: false, reason: 'Session expired' };
    }

    return { valid: true, session };
  } catch (error) {
    console.error('Session validation error:', error);
    return { valid: false, reason: 'Session validation failed' };
  }
}

// -----------------------------------------------------------------------------
// Session Creation
// -----------------------------------------------------------------------------
export async function createSession(
  userId: string,
  ip: string,
  userAgent: string,
  env: Env
): Promise<DeepSession> {
  const token = generateSecureToken();
  const now = Date.now();

  const session: DeepSession = {
    token,
    userId,
    createdAt: now,
    expiresAt: now + 86400000, // 24 hours
    ip,
    userAgent,
  };

  // Store in KV with TTL
  await env.SESSIONS.put(`session:${token}`, JSON.stringify(session), {
    expirationTtl: 86400, // 24 hours in seconds
  });

  return session;
}

// -----------------------------------------------------------------------------
// Session Destruction
// -----------------------------------------------------------------------------
export async function destroySession(token: string, env: Env): Promise<void> {
  await env.SESSIONS.delete(`session:${token}`);
}

// -----------------------------------------------------------------------------
// Utility Functions
// -----------------------------------------------------------------------------
function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};

  if (!cookieHeader) return cookies;

  cookieHeader.split(';').forEach((cookie) => {
    const [name, ...rest] = cookie.trim().split('=');
    if (name && rest.length > 0) {
      cookies[name] = rest.join('=');
    }
  });

  return cookies;
}

function generateSecureToken(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// -----------------------------------------------------------------------------
// Cookie Helpers
// -----------------------------------------------------------------------------
export function createSessionCookie(token: string, maxAge: number = 86400): string {
  return `dm_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

export function clearSessionCookie(): string {
  return 'dm_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
}
