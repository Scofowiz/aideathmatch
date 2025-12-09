// =============================================================================
// DEATH MATCH - Deep Layer Routes
// =============================================================================
// Admin/Power User Environment
// Dynamic, secured, stateful operations
// =============================================================================

import { Hono } from 'hono';
import type { Env, LayerContext } from '../types';
import { firePurgeAlert } from '../lib/webhook';

type Variables = {
  layerContext: LayerContext;
};

export const deepRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

// -----------------------------------------------------------------------------
// Authentication Check Middleware
// -----------------------------------------------------------------------------
deepRoutes.use('*', async (c, next) => {
  const ctx = c.get('layerContext');

  if (!ctx?.authenticated) {
    return c.json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Deep layer access required' },
    }, 401);
  }

  await next();
});

// -----------------------------------------------------------------------------
// Dashboard Data
// -----------------------------------------------------------------------------
deepRoutes.get('/dashboard', async (c) => {
  const ctx = c.get('layerContext');

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  // Fetch comprehensive stats
  const [matchesRes, statsRes, recentActivityRes] = await Promise.all([
    ledger.fetch(new Request('https://ledger/matches/all')),
    ledger.fetch(new Request('https://ledger/stats')),
    ledger.fetch(new Request('https://ledger/activity/recent')),
  ]);

  const matches = await matchesRes.json();
  const stats = await statsRes.json();
  const recentActivity = await recentActivityRes.json();

  return c.json({
    success: true,
    data: {
      user: {
        id: ctx.session?.userId,
        role: ctx.session?.userId === 'admin' ? 'admin' : 'power_user',
      },
      matches,
      stats,
      recentActivity,
    },
  }, 200);
});

// -----------------------------------------------------------------------------
// Match Management
// -----------------------------------------------------------------------------
deepRoutes.post('/matches', async (c) => {
  const ctx = c.get('layerContext');

  // Admin only
  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  const body = await c.req.json();
  const { title, options, startsAt, endsAt } = body as {
    title: string;
    options: { name: string }[];
    startsAt?: number;
    endsAt?: number;
  };

  if (!title || !options || options.length < 2) {
    return c.json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'Title and at least 2 options required' },
    }, 400);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/matches/create', {
    method: 'POST',
    body: JSON.stringify({
      title,
      options,
      startsAt: startsAt || Date.now(),
      endsAt,
      createdBy: ctx.session?.userId,
    }),
  }));

  const result = await response.json();

  return c.json({
    success: true,
    data: result,
  }, 201);
});

deepRoutes.put('/matches/:id', async (c) => {
  const ctx = c.get('layerContext');
  const matchId = c.req.param('id');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  const body = await c.req.json();

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/matches/${matchId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  }));

  if (!response.ok) {
    const error = await response.json();
    return c.json({ success: false, error }, response.status as 400);
  }

  const result = await response.json();

  return c.json({
    success: true,
    data: result,
  }, 200);
});

deepRoutes.post('/matches/:id/resolve', async (c) => {
  const ctx = c.get('layerContext');
  const matchId = c.req.param('id');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  const body = await c.req.json();
  const { winningOptionId } = body as { winningOptionId: string };

  if (!winningOptionId) {
    return c.json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'winningOptionId required' },
    }, 400);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/matches/${matchId}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ winningOptionId }),
  }));

  if (!response.ok) {
    const error = await response.json();
    return c.json({ success: false, error }, response.status as 400);
  }

  const result = await response.json();

  return c.json({
    success: true,
    data: result,
  }, 200);
});

// -----------------------------------------------------------------------------
// User Management
// -----------------------------------------------------------------------------
deepRoutes.get('/users', async (c) => {
  const ctx = c.get('layerContext');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/users'));
  const users = await response.json();

  return c.json({
    success: true,
    data: users,
  }, 200);
});

deepRoutes.get('/users/:id', async (c) => {
  const ctx = c.get('layerContext');
  const userId = c.req.param('id');

  // Users can view their own profile, admin can view all
  if (ctx.session?.userId !== 'admin' && ctx.session?.userId !== userId) {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Access denied' },
    }, 403);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request(`https://ledger/users/${userId}`));

  if (response.status === 404) {
    return c.json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'User not found' },
    }, 404);
  }

  const user = await response.json();

  return c.json({
    success: true,
    data: user,
  }, 200);
});

// -----------------------------------------------------------------------------
// Economy Management
// -----------------------------------------------------------------------------
deepRoutes.post('/economy/mint', async (c) => {
  const ctx = c.get('layerContext');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  const body = await c.req.json();
  const { userId, amount, reason } = body as {
    userId: string;
    amount: number;
    reason?: string;
  };

  if (!userId || !amount || amount <= 0) {
    return c.json({
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'userId and positive amount required' },
    }, 400);
  }

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  const response = await ledger.fetch(new Request('https://ledger/mint', {
    method: 'POST',
    body: JSON.stringify({
      userId,
      amount,
      reason,
      mintedBy: ctx.session?.userId,
    }),
  }));

  const result = await response.json();

  return c.json({
    success: true,
    data: result,
  }, 200);
});

deepRoutes.get('/economy/transactions', async (c) => {
  const ctx = c.get('layerContext');
  const limit = parseInt(c.req.query('limit') || '100', 10);
  const offset = parseInt(c.req.query('offset') || '0', 10);

  const ledgerId = c.env.LEDGER.idFromName('global');
  const ledger = c.env.LEDGER.get(ledgerId);

  // Admin sees all, users see their own
  const endpoint = ctx.session?.userId === 'admin'
    ? `https://ledger/transactions?limit=${limit}&offset=${offset}`
    : `https://ledger/transactions/${ctx.session?.userId}?limit=${limit}&offset=${offset}`;

  const response = await ledger.fetch(new Request(endpoint));
  const transactions = await response.json();

  return c.json({
    success: true,
    data: transactions,
  }, 200);
});

// -----------------------------------------------------------------------------
// Waitlist Management
// -----------------------------------------------------------------------------
deepRoutes.get('/waitlist', async (c) => {
  const ctx = c.get('layerContext');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  // List all waitlist entries
  const entries: { email: string; timestamp: number }[] = [];
  const list = await c.env.WAITLIST_DB.list({ prefix: 'waitlist:' });

  for (const key of list.keys) {
    const value = await c.env.WAITLIST_DB.get(key.name, 'json');
    if (value) {
      entries.push(value as { email: string; timestamp: number });
    }
  }

  // Sort by timestamp (newest first)
  entries.sort((a, b) => b.timestamp - a.timestamp);

  return c.json({
    success: true,
    data: {
      total: entries.length,
      entries,
    },
  }, 200);
});

// -----------------------------------------------------------------------------
// System Alerts
// -----------------------------------------------------------------------------
deepRoutes.post('/alerts/test', async (c) => {
  const ctx = c.get('layerContext');

  if (ctx.session?.userId !== 'admin') {
    return c.json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    }, 403);
  }

  // Fire test alert
  await firePurgeAlert({
    type: 'breach',
    severity: 'low',
    userId: ctx.session?.userId,
    ip: c.req.header('CF-Connecting-IP') || 'unknown',
    userAgent: c.req.header('User-Agent') || 'unknown',
    timestamp: Date.now(),
    details: { test: true, message: 'Test alert from admin dashboard' },
  }, c.env);

  return c.json({
    success: true,
    data: { message: 'Test alert sent' },
  }, 200);
});

// -----------------------------------------------------------------------------
// Session Info
// -----------------------------------------------------------------------------
deepRoutes.get('/session', async (c) => {
  const ctx = c.get('layerContext');

  return c.json({
    success: true,
    data: {
      userId: ctx.session?.userId,
      createdAt: ctx.session?.createdAt,
      expiresAt: ctx.session?.expiresAt,
      ip: ctx.session?.ip,
    },
  }, 200);
});

// -----------------------------------------------------------------------------
// Logout
// -----------------------------------------------------------------------------
deepRoutes.post('/logout', async (c) => {
  const ctx = c.get('layerContext');

  if (ctx.session?.token) {
    await c.env.SESSIONS.delete(`session:${ctx.session.token}`);
  }

  return c.json({
    success: true,
    data: { message: 'Logged out' },
  }, 200, {
    'Set-Cookie': 'dm_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0',
  });
});
