// =============================================================================
// DEATH MATCH - Rate Limiting Middleware
// =============================================================================
// Prevents bot-spamming on betting endpoints
// Uses Durable Objects for distributed, consistent rate limiting
// =============================================================================

import type { MiddlewareHandler } from 'hono';
import type { Env, RateLimitConfig, RateLimitResult } from '../../types';

// -----------------------------------------------------------------------------
// Rate Limit Middleware Factory
// -----------------------------------------------------------------------------
export const rateLimitMiddleware = (
  config: Partial<RateLimitConfig> = {}
): MiddlewareHandler<{ Bindings: Env }> => {
  const { windowMs = 60000, maxRequests = 100, keyPrefix = 'rl' } = config;

  return async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') || 'unknown';
    const path = new URL(c.req.url).pathname;
    const key = `${keyPrefix}:${ip}:${path}`;

    try {
      // Get rate limiter Durable Object
      const limiterId = c.env.RATE_LIMITER.idFromName(key);
      const limiter = c.env.RATE_LIMITER.get(limiterId);

      // Check rate limit
      const response = await limiter.fetch(
        new Request('https://rate-limiter/check', {
          method: 'POST',
          body: JSON.stringify({ windowMs, maxRequests }),
        })
      );

      const result: RateLimitResult = await response.json();

      // Set rate limit headers
      c.header('X-RateLimit-Limit', maxRequests.toString());
      c.header('X-RateLimit-Remaining', result.remaining.toString());
      c.header('X-RateLimit-Reset', result.resetAt.toString());

      if (!result.allowed) {
        c.header('Retry-After', (result.retryAfter || 60).toString());

        return c.json(
          {
            success: false,
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many requests. Please slow down.',
            },
            retryAfter: result.retryAfter,
          },
          429
        );
      }

      await next();
    } catch (error) {
      // If rate limiter fails, allow request but log error
      console.error('Rate limiter error:', error);
      await next();
    }
  };
};

// -----------------------------------------------------------------------------
// Sliding Window Rate Limiter (Fallback using KV)
// -----------------------------------------------------------------------------
export async function checkRateLimitKV(
  key: string,
  maxRequests: number,
  windowMs: number,
  kv: KVNamespace
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = now - windowMs;

  // Get current window data
  const data = await kv.get<{ requests: number[]; }>(key, 'json');
  let requests = data?.requests || [];

  // Filter to only requests within the window
  requests = requests.filter((timestamp) => timestamp > windowStart);

  // Check if limit exceeded
  if (requests.length >= maxRequests) {
    const oldestRequest = Math.min(...requests);
    const resetAt = oldestRequest + windowMs;

    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfter: Math.ceil((resetAt - now) / 1000),
    };
  }

  // Add current request
  requests.push(now);

  // Store updated data
  await kv.put(key, JSON.stringify({ requests }), {
    expirationTtl: Math.ceil(windowMs / 1000) + 60, // Add buffer
  });

  return {
    allowed: true,
    remaining: maxRequests - requests.length,
    resetAt: now + windowMs,
  };
}

// -----------------------------------------------------------------------------
// Token Bucket Rate Limiter (for higher throughput scenarios)
// -----------------------------------------------------------------------------
export class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  private readonly capacity: number;
  private readonly refillRate: number; // tokens per second

  constructor(capacity: number, refillRate: number) {
    this.capacity = capacity;
    this.refillRate = refillRate;
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  consume(tokens: number = 1): RateLimitResult {
    this.refill();

    if (this.tokens >= tokens) {
      this.tokens -= tokens;
      return {
        allowed: true,
        remaining: Math.floor(this.tokens),
        resetAt: Date.now() + Math.ceil((this.capacity - this.tokens) / this.refillRate) * 1000,
      };
    }

    const waitTime = Math.ceil((tokens - this.tokens) / this.refillRate);
    return {
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + waitTime * 1000,
      retryAfter: waitTime,
    };
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    const tokensToAdd = elapsed * this.refillRate;

    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  getState(): { tokens: number; lastRefill: number } {
    return { tokens: this.tokens, lastRefill: this.lastRefill };
  }

  setState(state: { tokens: number; lastRefill: number }): void {
    this.tokens = state.tokens;
    this.lastRefill = state.lastRefill;
  }
}

// -----------------------------------------------------------------------------
// Aggressive Rate Limiting for Betting Endpoints
// -----------------------------------------------------------------------------
export const bettingRateLimitMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  // More aggressive limits for betting
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const userId = c.req.header('X-User-ID') || 'anonymous';

  // Per-IP limit
  const ipKey = `bet:ip:${ip}`;
  const ipLimit = await checkRateLimitKV(ipKey, 10, 60000, c.env.CACHE);

  if (!ipLimit.allowed) {
    return c.json(
      {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many betting requests. Please wait before placing more bets.',
        },
        retryAfter: ipLimit.retryAfter,
      },
      429
    );
  }

  // Per-user limit (stricter)
  if (userId !== 'anonymous') {
    const userKey = `bet:user:${userId}`;
    const userLimit = await checkRateLimitKV(userKey, 5, 60000, c.env.CACHE);

    if (!userLimit.allowed) {
      return c.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'You are placing bets too quickly. Please slow down.',
          },
          retryAfter: userLimit.retryAfter,
        },
        429
      );
    }
  }

  await next();
};
