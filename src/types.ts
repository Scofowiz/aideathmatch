// =============================================================================
// DEATH MATCH - Type Definitions
// =============================================================================

// -----------------------------------------------------------------------------
// Environment Bindings
// -----------------------------------------------------------------------------
export interface Env {
  // KV Namespaces
  SESSIONS: KVNamespace;
  CACHE: KVNamespace;
  WAITLIST_DB: KVNamespace;

  // Durable Objects
  LEDGER: DurableObjectNamespace;
  RATE_LIMITER: DurableObjectNamespace;

  // Environment Variables
  ENVIRONMENT: string;
  SURFACE_DOMAIN: string;

  // Secrets (configured via wrangler secret)
  SUDO_KEY: string;
  WEBHOOK_URL: string;
  WEBHOOK_SECRET: string;
}

// -----------------------------------------------------------------------------
// Session Types
// -----------------------------------------------------------------------------
export interface DeepSession {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
}

export interface SessionValidation {
  valid: boolean;
  session?: DeepSession;
  reason?: string;
}

// -----------------------------------------------------------------------------
// Layer Detection
// -----------------------------------------------------------------------------
export type Layer = 'surface' | 'deep' | 'gateway';

export interface LayerContext {
  layer: Layer;
  authenticated: boolean;
  session?: DeepSession;
}

// -----------------------------------------------------------------------------
// Economy Types - $SUDO Token System
// -----------------------------------------------------------------------------
export interface SudoBalance {
  userId: string;
  balance: number;
  lockedBalance: number; // In active bets
  lastUpdated: number;
}

export interface Bet {
  id: string;
  userId: string;
  matchId: string;
  option: string;
  amount: number;
  odds: number;
  status: 'pending' | 'won' | 'lost' | 'cancelled';
  createdAt: number;
  resolvedAt?: number;
}

export interface Match {
  id: string;
  title: string;
  options: MatchOption[];
  status: 'open' | 'locked' | 'resolved';
  totalPool: number;
  createdAt: number;
  lockedAt?: number;
  resolvedAt?: number;
  winningOption?: string;
}

export interface MatchOption {
  id: string;
  name: string;
  totalBets: number;
  odds: number;
}

export interface LedgerTransaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'bet' | 'win' | 'refund';
  userId: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  metadata?: Record<string, unknown>;
  timestamp: number;
}

// -----------------------------------------------------------------------------
// Voting Types (Surface Layer)
// -----------------------------------------------------------------------------
export interface Vote {
  matchId: string;
  optionId: string;
  timestamp: number;
  fingerprint: string; // Browser fingerprint for rate limiting
}

export interface VoteResult {
  matchId: string;
  options: {
    id: string;
    name: string;
    votes: number;
    percentage: number;
  }[];
  totalVotes: number;
}

// -----------------------------------------------------------------------------
// Webhook / Alert Types
// -----------------------------------------------------------------------------
export interface PurgeAlert {
  type: 'breach' | 'high_volume' | 'suspicious_activity';
  severity: 'low' | 'medium' | 'high' | 'critical';
  userId?: string;
  ip: string;
  userAgent: string;
  timestamp: number;
  details: Record<string, unknown>;
}

export interface WebhookPayload {
  event: string;
  timestamp: number;
  data: PurgeAlert;
  signature: string;
}

// -----------------------------------------------------------------------------
// Rate Limiting
// -----------------------------------------------------------------------------
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfter?: number;
}

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

// -----------------------------------------------------------------------------
// API Response Types
// -----------------------------------------------------------------------------
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  meta?: {
    timestamp: number;
    requestId: string;
  };
}
