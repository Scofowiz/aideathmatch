// =============================================================================
// DEATH MATCH - Surface Layer Routes
// =============================================================================
// Public-facing gallery with voting mechanics
// High-availability, static-first delivery with aggressive caching
// =============================================================================

import { Hono } from 'hono';
import type { Env } from '../types';

export const surfaceRoutes = new Hono<{ Bindings: Env }>();

// -----------------------------------------------------------------------------
// Gallery / Match Listing
// -----------------------------------------------------------------------------
surfaceRoutes.get('/matches', async (c) => {
  // Try cache first
  const cached = await c.env.CACHE.get('surface:matches', 'json');

  if (cached) {
    return c.json({
      success: true,
      data: cached,
      meta: { cached: true, timestamp: Date.now() },
    }, 200, {
      'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
    });
  }

  // Fetch from Durable Object
  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/matches/public'));
  const matches = await response.json();

  // Cache for 30 seconds
  await c.env.CACHE.put('surface:matches', JSON.stringify(matches), {
    expirationTtl: 30,
  });

  return c.json({
    success: true,
    data: matches,
    meta: { cached: false, timestamp: Date.now() },
  }, 200, {
    'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
  });
});

// -----------------------------------------------------------------------------
// Single Match Details
// -----------------------------------------------------------------------------
surfaceRoutes.get('/matches/:id', async (c) => {
  const matchId = c.req.param('id');
  const cacheKey = `surface:match:${matchId}`;

  // Try cache first
  const cached = await c.env.CACHE.get(cacheKey, 'json');

  if (cached) {
    return c.json({
      success: true,
      data: cached,
      meta: { cached: true },
    }, 200, {
      'Cache-Control': 'public, max-age=10, stale-while-revalidate=30',
    });
  }

  // Fetch from Durable Object
  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/match/${matchId}/public`));

  if (response.status === 404) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Match not found' } }, 404);
  }

  const match = await response.json();

  // Cache for 10 seconds (matches update frequently during voting)
  await c.env.CACHE.put(cacheKey, JSON.stringify(match), {
    expirationTtl: 10,
  });

  return c.json({
    success: true,
    data: match,
    meta: { cached: false },
  }, 200, {
    'Cache-Control': 'public, max-age=10, stale-while-revalidate=30',
  });
});

// -----------------------------------------------------------------------------
// Voting Endpoint (Simple Read/Write)
// -----------------------------------------------------------------------------
surfaceRoutes.post('/vote', async (c) => {
  const body = await c.req.json();
  const { matchId, optionId, fingerprint } = body as {
    matchId: string;
    optionId: string;
    fingerprint: string;
  };

  if (!matchId || !optionId) {
    return c.json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'matchId and optionId are required' },
    }, 400);
  }

  // Rate limit by fingerprint/IP
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const rateLimitKey = `vote:${ip}:${matchId}`;
  const lastVote = await c.env.CACHE.get(rateLimitKey);

  if (lastVote) {
    return c.json({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'You have already voted on this match recently' },
    }, 429);
  }

  // Record vote in Durable Object
  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/vote', {
    method: 'POST',
    body: JSON.stringify({
      matchId,
      optionId,
      fingerprint: fingerprint || ip,
      timestamp: Date.now(),
    }),
  }));

  if (!response.ok) {
    const error = await response.json();
    return c.json({ success: false, error }, response.status as 400);
  }

  // Set rate limit (1 vote per match per 5 minutes)
  await c.env.CACHE.put(rateLimitKey, Date.now().toString(), {
    expirationTtl: 300,
  });

  // Invalidate match cache
  await c.env.CACHE.delete(`surface:match:${matchId}`);
  await c.env.CACHE.delete('surface:matches');

  const result = await response.json();

  return c.json({
    success: true,
    data: result,
    meta: { timestamp: Date.now() },
  }, 200);
});

// -----------------------------------------------------------------------------
// Vote Results (Real-time polling)
// -----------------------------------------------------------------------------
surfaceRoutes.get('/votes/:matchId', async (c) => {
  const matchId = c.req.param('matchId');

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/votes/${matchId}`));

  if (response.status === 404) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Match not found' } }, 404);
  }

  const results = await response.json();

  return c.json({
    success: true,
    data: results,
  }, 200, {
    // Short cache for real-time feel
    'Cache-Control': 'public, max-age=5',
  });
});

// -----------------------------------------------------------------------------
// Waitlist Signup
// -----------------------------------------------------------------------------
surfaceRoutes.post('/waitlist', async (c) => {
  const body = await c.req.json();
  const { email } = body as { email: string };

  if (!email || !isValidEmail(email)) {
    return c.json({
      success: false,
      error: { code: 'INVALID_EMAIL', message: 'Valid email is required' },
    }, 400);
  }

  // Check if already on waitlist
  const existing = await c.env.WAITLIST_DB.get(`waitlist:${email.toLowerCase()}`);
  if (existing) {
    return c.json({
      success: true,
      data: { message: 'You are already on the waitlist!' },
    }, 200);
  }

  // Add to waitlist
  const entry = {
    email: email.toLowerCase(),
    timestamp: Date.now(),
    ip: c.req.header('CF-Connecting-IP') || 'unknown',
    userAgent: c.req.header('User-Agent') || 'unknown',
  };

  await c.env.WAITLIST_DB.put(`waitlist:${email.toLowerCase()}`, JSON.stringify(entry));

  return c.json({
    success: true,
    data: { message: 'Welcome to the waitlist!' },
  }, 201);
});

// -----------------------------------------------------------------------------
// Leaderboard
// -----------------------------------------------------------------------------
surfaceRoutes.get('/leaderboard', async (c) => {
  const cached = await c.env.CACHE.get('surface:leaderboard', 'json');

  if (cached) {
    return c.json({
      success: true,
      data: cached,
      meta: { cached: true },
    }, 200, {
      'Cache-Control': 'public, max-age=60',
    });
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/leaderboard'));
  const leaderboard = await response.json();

  await c.env.CACHE.put('surface:leaderboard', JSON.stringify(leaderboard), {
    expirationTtl: 60,
  });

  return c.json({
    success: true,
    data: leaderboard,
  }, 200, {
    'Cache-Control': 'public, max-age=60',
  });
});

// -----------------------------------------------------------------------------
// Health Check
// -----------------------------------------------------------------------------
surfaceRoutes.get('/health', (c) => {
  return c.json({
    success: true,
    data: {
      status: 'healthy',
      layer: 'surface',
      timestamp: Date.now(),
    },
  }, 200);
});

// -----------------------------------------------------------------------------
// Utility Functions
// -----------------------------------------------------------------------------
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}
