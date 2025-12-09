// =============================================================================
// DEATH MATCH - Purge Alert System
// =============================================================================
// Real-time event notification when users breach the Surface layer
// Fires high-priority webhooks with near-zero latency
// =============================================================================

import type { Env, PurgeAlert, WebhookPayload } from '../types';

// -----------------------------------------------------------------------------
// Fire Purge Alert (Near-Zero Latency)
// -----------------------------------------------------------------------------
export async function firePurgeAlert(alert: PurgeAlert, env: Env): Promise<void> {
  const webhookUrl = env.WEBHOOK_URL;

  if (!webhookUrl) {
    console.log('PURGE ALERT (no webhook configured):', JSON.stringify(alert));
    return;
  }

  try {
    // Create signed payload
    const payload: WebhookPayload = {
      event: `deathmatch.${alert.type}`,
      timestamp: alert.timestamp,
      data: alert,
      signature: await signPayload(alert, env.WEBHOOK_SECRET || ''),
    };

    // Fire webhook - don't await response for near-zero latency
    // Use Promise.allSettled to send to multiple endpoints if configured
    const endpoints = parseWebhookEndpoints(webhookUrl);

    await Promise.allSettled(
      endpoints.map((endpoint) => sendWebhook(endpoint, payload))
    );

    console.log(`Purge alert fired: ${alert.type} (severity: ${alert.severity})`);
  } catch (error) {
    console.error('Failed to fire purge alert:', error);
  }
}

// -----------------------------------------------------------------------------
// Send Webhook Request
// -----------------------------------------------------------------------------
async function sendWebhook(url: string, payload: WebhookPayload): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000); // 5s timeout

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'DeathMatch-PurgeSystem/1.0',
        'X-DeathMatch-Event': payload.event,
        'X-DeathMatch-Signature': payload.signature,
        'X-DeathMatch-Timestamp': payload.timestamp.toString(),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`Webhook failed: ${response.status} ${response.statusText}`);
    }
  } finally {
    clearTimeout(timeout);
  }
}

// -----------------------------------------------------------------------------
// Sign Payload (HMAC-SHA256)
// -----------------------------------------------------------------------------
async function signPayload(data: unknown, secret: string): Promise<string> {
  if (!secret) return 'unsigned';

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(JSON.stringify(data))
  );

  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// -----------------------------------------------------------------------------
// Parse Multiple Webhook Endpoints
// -----------------------------------------------------------------------------
function parseWebhookEndpoints(webhookUrl: string): string[] {
  // Support comma-separated URLs for multiple endpoints
  return webhookUrl
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url.length > 0);
}

// -----------------------------------------------------------------------------
// Format Alert for Different Services
// -----------------------------------------------------------------------------
export function formatForDiscord(alert: PurgeAlert): object {
  const severityColors: Record<string, number> = {
    low: 0x00ff00,      // Green
    medium: 0xffaa00,   // Orange
    high: 0xff4444,     // Red
    critical: 0xff0000, // Bright Red
  };

  return {
    embeds: [
      {
        title: `PURGE ALERT: ${alert.type.toUpperCase()}`,
        description: `Severity: **${alert.severity.toUpperCase()}**`,
        color: severityColors[alert.severity] || 0x888888,
        fields: [
          { name: 'User ID', value: alert.userId || 'Unknown', inline: true },
          { name: 'IP Address', value: alert.ip, inline: true },
          { name: 'Timestamp', value: new Date(alert.timestamp).toISOString(), inline: false },
          { name: 'Details', value: '```json\n' + JSON.stringify(alert.details, null, 2) + '\n```', inline: false },
        ],
        footer: {
          text: 'Death Match Security System',
        },
      },
    ],
  };
}

export function formatForPushover(alert: PurgeAlert): object {
  const priorityMap: Record<string, number> = {
    low: -1,
    medium: 0,
    high: 1,
    critical: 2, // Emergency - requires acknowledgement
  };

  return {
    title: `PURGE: ${alert.type}`,
    message: `[${alert.severity.toUpperCase()}] User ${alert.userId || 'unknown'} from ${alert.ip}`,
    priority: priorityMap[alert.severity] || 0,
    sound: alert.severity === 'critical' ? 'siren' : 'pushover',
    timestamp: Math.floor(alert.timestamp / 1000),
  };
}

export function formatForSlack(alert: PurgeAlert): object {
  const severityEmoji: Record<string, string> = {
    low: ':white_check_mark:',
    medium: ':warning:',
    high: ':rotating_light:',
    critical: ':skull:',
  };

  return {
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${severityEmoji[alert.severity]} PURGE ALERT: ${alert.type.toUpperCase()}`,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Severity:*\n${alert.severity}` },
          { type: 'mrkdwn', text: `*User:*\n${alert.userId || 'Unknown'}` },
          { type: 'mrkdwn', text: `*IP:*\n${alert.ip}` },
          { type: 'mrkdwn', text: `*Time:*\n${new Date(alert.timestamp).toISOString()}` },
        ],
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '```' + JSON.stringify(alert.details, null, 2) + '```',
        },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Alert Type Helpers
// -----------------------------------------------------------------------------
export function createBreachAlert(
  userId: string,
  ip: string,
  userAgent: string,
  details: Record<string, unknown> = {}
): PurgeAlert {
  return {
    type: 'breach',
    severity: 'critical',
    userId,
    ip,
    userAgent,
    timestamp: Date.now(),
    details,
  };
}

export function createHighVolumeAlert(
  ip: string,
  userAgent: string,
  requestCount: number
): PurgeAlert {
  return {
    type: 'high_volume',
    severity: 'high',
    ip,
    userAgent,
    timestamp: Date.now(),
    details: { requestCount },
  };
}

export function createSuspiciousActivityAlert(
  ip: string,
  userAgent: string,
  reason: string,
  details: Record<string, unknown> = {}
): PurgeAlert {
  return {
    type: 'suspicious_activity',
    severity: 'medium',
    ip,
    userAgent,
    timestamp: Date.now(),
    details: { reason, ...details },
  };
}
