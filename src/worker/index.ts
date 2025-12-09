// =============================================================================
// DEATH MATCH - Worker Entry Point (The Bouncer)
// =============================================================================
// This Worker sits in front of everything. It decides:
// - Surface Layer: Public gallery, static assets, voting
// - Deep Layer: Admin dashboard, economy endpoints
// - Gateway: 404 terminal interface for authentication
// =============================================================================

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env, LayerContext, PurgeAlert } from '../types';
import { detectLayer, validateSession, createSession, createSessionCookie } from './bouncer';
import { surfaceRoutes } from '../surface/routes';
import { deepRoutes } from '../deep/routes';
import { gatewayHandler } from './gateway';
import { rateLimitMiddleware } from './middleware/rate-limit';
import { securityMiddleware } from './middleware/security';
import { blackPageHTML } from '../surface/black-page';
import { firePurgeAlert } from '../lib/webhook';

// Re-export Durable Objects
export { SudoLedger } from '../durable-objects/ledger';
export { RateLimiter } from '../durable-objects/rate-limiter';

type Variables = {
  layerContext: LayerContext;
  requestId: string;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// -----------------------------------------------------------------------------
// Global Middleware
// -----------------------------------------------------------------------------

// CORS for API endpoints
app.use('/api/*', cors({
  origin: ['https://aideathmatch.com', 'https://www.aideathmatch.com'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'X-Sudo-Key'],
  credentials: true,
}));

// Request ID generation
app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-ID', requestId);
  await next();
});

// Security middleware (DDoS protection headers)
app.use('*', securityMiddleware);

// Rate limiting on sensitive endpoints
app.use('/api/economy/*', rateLimitMiddleware({ maxRequests: 100, windowMs: 60000 }));
app.use('/api/deep/*', rateLimitMiddleware({ maxRequests: 50, windowMs: 60000 }));

// -----------------------------------------------------------------------------
// Layer Detection Middleware (The Bouncer Logic)
// -----------------------------------------------------------------------------
app.use('*', async (c, next) => {
  const layer = await detectLayer(c.req, c.env);
  const session = await validateSession(c.req, c.env);

  c.set('layerContext', {
    layer,
    authenticated: session.valid,
    session: session.session,
  });

  await next();
});

// -----------------------------------------------------------------------------
// THE BLACK PAGE - Root Landing (Surface Layer)
// -----------------------------------------------------------------------------
app.get('/', async (c) => {
  const ctx = c.get('layerContext');

  // If already authenticated, redirect to Deep Layer
  if (ctx.authenticated) {
    return c.redirect('/deep', 302);
  }

  // Serve the Black Page
  return c.html(blackPageHTML, 200, {
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    'X-Layer': 'surface',
  });
});

// -----------------------------------------------------------------------------
// THE GATEWAY API - Email/Sudo Input Handler
// -----------------------------------------------------------------------------
app.post('/api/enter', async (c) => {
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const userAgent = c.req.header('User-Agent') || 'unknown';

  try {
    const body = await c.req.json() as { input?: string };
    const input = (body.input || '').trim();

    if (!input) {
      return c.json({ status: 'ERROR', message: 'EMPTY_INPUT' }, 400);
    }

    // THE EASTER EGG TRAP - Check for sudo
    if (input.toLowerCase() === 'sudo') {
      // BREACH DETECTED - Create session
      const session = await createSession(
        `user_${crypto.randomUUID().substring(0, 8)}`,
        ip,
        userAgent,
        c.env
      );

      // Fire the Purge Alert (near-zero latency)
      const alert: PurgeAlert = {
        type: 'breach',
        severity: 'critical',
        userId: session.userId,
        ip,
        userAgent,
        timestamp: Date.now(),
        details: {
          method: 'sudo_command',
          path: '/api/enter',
        },
      };

      // Fire and forget for near-zero latency
      c.executionCtx.waitUntil(firePurgeAlert(alert, c.env));

      return c.json({
        status: 'BREACH',
        message: 'WE SEE YOU. WATCH YOUR INBOX.',
        redirect: '/deep',
        token: session.token,
      }, 200, {
        'Set-Cookie': createSessionCookie(session.token),
      });
    }

    // STANDARD FLOW: Email validation and waitlist signup
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailRegex.test(input)) {
      // Check if already on waitlist
      const existing = await c.env.WAITLIST_DB.get(input.toLowerCase());
      if (existing) {
        return c.json({
          status: 'SUCCESS',
          message: 'ALREADY_REGISTERED. STANDBY.',
        }, 200);
      }

      // Save to waitlist
      await c.env.WAITLIST_DB.put(input.toLowerCase(), JSON.stringify({
        email: input.toLowerCase(),
        timestamp: Date.now(),
        ip,
        userAgent,
      }));

      return c.json({
        status: 'SUCCESS',
        message: 'ACCESS_PENDING...',
      }, 200);
    }

    // Invalid input
    return c.json({ status: 'ERROR', message: 'INVALID_SYNTAX' }, 400);

  } catch (err) {
    console.error('Enter API error:', err);
    return c.json({ status: 'ERROR', message: 'SYSTEM_FAILURE' }, 500);
  }
});

// -----------------------------------------------------------------------------
// Surface Layer Routes (Public Gallery)
// -----------------------------------------------------------------------------
app.route('/api/surface', surfaceRoutes);

// Static asset serving with aggressive caching
app.get('/assets/*', async (c) => {
  // Let Cloudflare handle static assets from /public
  // This will be handled by the [assets] config in wrangler.toml
  return c.notFound();
});

// -----------------------------------------------------------------------------
// Deep Layer Routes (Admin Dashboard)
// -----------------------------------------------------------------------------
app.route('/api/deep', deepRoutes);

// Deep layer page rendering (Edge-side)
app.get('/deep/*', async (c) => {
  const ctx = c.get('layerContext');

  if (!ctx.authenticated) {
    // Not authenticated - redirect to surface with subtle hint
    return c.redirect('/', 302);
  }

  // Render Deep Layer dashboard
  const { renderDeepDashboard } = await import('../deep/render');
  const html = await renderDeepDashboard(ctx, c.env);

  return c.html(html, 200, {
    'Cache-Control': 'private, no-store',
    'X-Layer': 'deep',
  });
});

// -----------------------------------------------------------------------------
// Economy Routes ($SUDO Token System)
// -----------------------------------------------------------------------------
app.post('/api/economy/bet', async (c) => {
  const ctx = c.get('layerContext');

  if (!ctx.authenticated) {
    return c.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Access denied' } }, 401);
  }

  const body = await c.req.json();
  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/bet', {
    method: 'POST',
    body: JSON.stringify({
      userId: ctx.session!.userId,
      ...body,
    }),
  }));

  return c.json(await response.json(), response.status as 200);
});

app.get('/api/economy/balance/:userId', async (c) => {
  const ctx = c.get('layerContext');
  const userId = c.req.param('userId');

  if (!ctx.authenticated || ctx.session?.userId !== userId) {
    return c.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Access denied' } }, 401);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/balance/${userId}`));
  return c.json(await response.json(), response.status as 200);
});

app.get('/api/economy/matches', async (c) => {
  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/matches'));
  return c.json(await response.json(), response.status as 200);
});

// -----------------------------------------------------------------------------
// 404 Gateway (Interactive Terminal)
// -----------------------------------------------------------------------------
app.notFound(async (c) => {
  return gatewayHandler(c);
});

// -----------------------------------------------------------------------------
// Error Handler
// -----------------------------------------------------------------------------
app.onError((err, c) => {
  console.error('Unhandled error:', err);

  return c.json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: c.env.ENVIRONMENT === 'production' ? 'Internal server error' : err.message,
    },
    meta: {
      timestamp: Date.now(),
      requestId: c.get('requestId'),
    },
  }, 500);
});

export default app;
