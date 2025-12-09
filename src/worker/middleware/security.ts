// =============================================================================
// DEATH MATCH - Security Middleware
// =============================================================================
// DDoS protection, security headers, and request validation
// =============================================================================

import type { MiddlewareHandler } from 'hono';
import type { Env } from '../../types';

// -----------------------------------------------------------------------------
// Security Middleware
// -----------------------------------------------------------------------------
export const securityMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  // Security Headers
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('X-XSS-Protection', '1; mode=block');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  // CSP for pages (not API)
  if (!c.req.url.includes('/api/')) {
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'"
    );
  }

  // Block suspicious requests
  const userAgent = c.req.header('User-Agent') || '';
  const blockedAgents = [
    'sqlmap',
    'nikto',
    'nmap',
    'masscan',
    'nuclei',
    'dirbuster',
    'gobuster',
    'wpscan',
  ];

  for (const agent of blockedAgents) {
    if (userAgent.toLowerCase().includes(agent)) {
      console.log(`Blocked suspicious user agent: ${userAgent}`);
      return c.json({ error: 'Forbidden' }, 403);
    }
  }

  // Block requests with suspicious patterns in URL
  const url = c.req.url;
  const suspiciousPatterns = [
    /\.\.\//, // Path traversal
    /<script/i, // XSS attempt
    /union\s+select/i, // SQL injection
    /\bor\b\s+1\s*=\s*1/i, // SQL injection
    /\/etc\/passwd/, // LFI attempt
    /\/proc\/self/, // LFI attempt
  ];

  for (const pattern of suspiciousPatterns) {
    if (pattern.test(url)) {
      console.log(`Blocked suspicious URL pattern: ${url}`);
      return c.json({ error: 'Forbidden' }, 403);
    }
  }

  // Add Cloudflare-specific headers for debugging (dev only)
  if (c.env.ENVIRONMENT !== 'production') {
    c.header('X-CF-Ray', c.req.header('CF-Ray') || 'local');
    c.header('X-CF-Country', c.req.header('CF-IPCountry') || 'XX');
  }

  await next();
};

// -----------------------------------------------------------------------------
// Bot Detection Middleware
// -----------------------------------------------------------------------------
export const botDetectionMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const cfBotScore = c.req.header('CF-Bot-Score');
  const cfVerifiedBot = c.req.header('CF-Verified-Bot');

  // If Cloudflare Bot Management is enabled, use its score
  if (cfBotScore) {
    const score = parseInt(cfBotScore, 10);

    // Score below 30 is likely a bot
    if (score < 30 && cfVerifiedBot !== 'true') {
      console.log(`Blocked likely bot: score=${score}`);
      return c.json({ error: 'Bot detected' }, 403);
    }
  }

  await next();
};

// -----------------------------------------------------------------------------
// Request Size Limiter
// -----------------------------------------------------------------------------
export const requestSizeLimiter = (maxSize: number): MiddlewareHandler<{ Bindings: Env }> => {
  return async (c, next) => {
    const contentLength = c.req.header('Content-Length');

    if (contentLength) {
      const size = parseInt(contentLength, 10);

      if (size > maxSize) {
        return c.json(
          { error: 'Request too large', maxSize },
          413
        );
      }
    }

    await next();
  };
};

// -----------------------------------------------------------------------------
// IP Allowlist/Blocklist
// -----------------------------------------------------------------------------
export const ipFilterMiddleware = (
  allowlist?: string[],
  blocklist?: string[]
): MiddlewareHandler<{ Bindings: Env }> => {
  return async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') || '';

    // Check blocklist first
    if (blocklist && blocklist.includes(ip)) {
      console.log(`Blocked IP: ${ip}`);
      return c.json({ error: 'Access denied' }, 403);
    }

    // If allowlist is specified, only allow those IPs
    if (allowlist && allowlist.length > 0 && !allowlist.includes(ip)) {
      console.log(`IP not in allowlist: ${ip}`);
      return c.json({ error: 'Access denied' }, 403);
    }

    await next();
  };
};
