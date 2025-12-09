// =============================================================================
// DEATH MATCH - Rate Limiter (Durable Object)
// =============================================================================
// Distributed rate limiting with consistency guarantees
// Prevents bot-spamming on betting endpoints
// =============================================================================

import type { RateLimitResult } from '../types';

interface RateLimitState {
  requests: number[];
  tokens: number;
  lastRefill: number;
}

export class RateLimiter implements DurableObject {
  private state: DurableObjectState;
  private data: RateLimitState;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.data = {
      requests: [],
      tokens: 100, // Default capacity
      lastRefill: Date.now(),
    };

    // Load persisted state
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<RateLimitState>('data');
      if (stored) {
        this.data = stored;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/check' && request.method === 'POST') {
      const body = await request.json() as { windowMs?: number; maxRequests?: number };
      const { windowMs = 60000, maxRequests = 100 } = body;

      const result = this.checkSlidingWindow(windowMs, maxRequests);
      await this.persist();

      return Response.json(result);
    }

    if (path === '/token-bucket' && request.method === 'POST') {
      const body = await request.json() as { tokens?: number; capacity?: number; refillRate?: number };
      const { tokens = 1, capacity = 100, refillRate = 10 } = body;

      const result = this.checkTokenBucket(tokens, capacity, refillRate);
      await this.persist();

      return Response.json(result);
    }

    if (path === '/reset' && request.method === 'POST') {
      this.data = {
        requests: [],
        tokens: 100,
        lastRefill: Date.now(),
      };
      await this.persist();
      return Response.json({ success: true });
    }

    if (path === '/status' && request.method === 'GET') {
      return Response.json({
        slidingWindow: {
          requestCount: this.data.requests.length,
          oldestRequest: this.data.requests[0] || null,
        },
        tokenBucket: {
          tokens: this.data.tokens,
          lastRefill: this.data.lastRefill,
        },
      });
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  // ---------------------------------------------------------------------------
  // Sliding Window Rate Limiting
  // ---------------------------------------------------------------------------
  private checkSlidingWindow(windowMs: number, maxRequests: number): RateLimitResult {
    const now = Date.now();
    const windowStart = now - windowMs;

    // Remove expired requests
    this.data.requests = this.data.requests.filter((timestamp) => timestamp > windowStart);

    // Check if limit exceeded
    if (this.data.requests.length >= maxRequests) {
      const oldestRequest = Math.min(...this.data.requests);
      const resetAt = oldestRequest + windowMs;

      return {
        allowed: false,
        remaining: 0,
        resetAt,
        retryAfter: Math.ceil((resetAt - now) / 1000),
      };
    }

    // Add current request
    this.data.requests.push(now);

    return {
      allowed: true,
      remaining: maxRequests - this.data.requests.length,
      resetAt: now + windowMs,
    };
  }

  // ---------------------------------------------------------------------------
  // Token Bucket Rate Limiting (Higher Throughput)
  // ---------------------------------------------------------------------------
  private checkTokenBucket(tokensNeeded: number, capacity: number, refillRate: number): RateLimitResult {
    const now = Date.now();

    // Refill tokens based on time elapsed
    const elapsed = (now - this.data.lastRefill) / 1000; // in seconds
    const tokensToAdd = elapsed * refillRate;
    this.data.tokens = Math.min(capacity, this.data.tokens + tokensToAdd);
    this.data.lastRefill = now;

    // Check if we have enough tokens
    if (this.data.tokens >= tokensNeeded) {
      this.data.tokens -= tokensNeeded;

      return {
        allowed: true,
        remaining: Math.floor(this.data.tokens),
        resetAt: now + Math.ceil((capacity - this.data.tokens) / refillRate) * 1000,
      };
    }

    // Not enough tokens
    const waitTime = Math.ceil((tokensNeeded - this.data.tokens) / refillRate);

    return {
      allowed: false,
      remaining: 0,
      resetAt: now + waitTime * 1000,
      retryAfter: waitTime,
    };
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------
  private async persist(): Promise<void> {
    // Only keep requests from the last hour to prevent storage bloat
    const oneHourAgo = Date.now() - 3600000;
    this.data.requests = this.data.requests.filter((t) => t > oneHourAgo);

    await this.state.storage.put('data', this.data);
  }
}
