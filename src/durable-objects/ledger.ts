// =============================================================================
// DEATH MATCH - $SUDO Token Ledger (Durable Object)
// =============================================================================
// Handles high-concurrency betting mechanics with consistency guarantees
// If 5,000 users bet on "Option A" in one second, the ledger cannot drift
// =============================================================================

import type { Match, MatchOption, Bet, SudoBalance, LedgerTransaction } from '../types';

interface LedgerState {
  balances: Map<string, SudoBalance>;
  matches: Map<string, Match>;
  bets: Map<string, Bet>;
  transactions: LedgerTransaction[];
  votes: Map<string, Map<string, number>>; // matchId -> optionId -> count
  activity: { type: string; userId: string; details?: string; timestamp: number }[];
}

export class SudoLedger implements DurableObject {
  private state: DurableObjectState;
  private data: LedgerState;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.data = {
      balances: new Map(),
      matches: new Map(),
      bets: new Map(),
      transactions: [],
      votes: new Map(),
      activity: [],
    };

    // Load persisted state
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<LedgerState>('data');
      if (stored) {
        this.data = {
          balances: new Map(Object.entries(stored.balances || {})),
          matches: new Map(Object.entries(stored.matches || {})),
          bets: new Map(Object.entries(stored.bets || {})),
          transactions: stored.transactions || [],
          votes: new Map(Object.entries(stored.votes || {}).map(([k, v]) => [k, new Map(Object.entries(v))])),
          activity: stored.activity || [],
        };
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      // -------------------------------------------------------------------------
      // Balance Operations
      // -------------------------------------------------------------------------
      if (path.startsWith('/balance/') && method === 'GET') {
        const userId = path.split('/balance/')[1];
        const balance = this.data.balances.get(userId) || this.createDefaultBalance(userId);
        return Response.json(balance);
      }

      // -------------------------------------------------------------------------
      // Mint Tokens (Admin)
      // -------------------------------------------------------------------------
      if (path === '/mint' && method === 'POST') {
        const body = await request.json() as { userId: string; amount: number; reason?: string; mintedBy?: string };
        const { userId, amount, reason, mintedBy } = body;

        const balance = this.data.balances.get(userId) || this.createDefaultBalance(userId);
        const balanceBefore = balance.balance;

        balance.balance += amount;
        balance.lastUpdated = Date.now();

        this.data.balances.set(userId, balance);

        // Record transaction
        const tx: LedgerTransaction = {
          id: crypto.randomUUID(),
          type: 'deposit',
          userId,
          amount,
          balanceBefore,
          balanceAfter: balance.balance,
          metadata: { reason, mintedBy },
          timestamp: Date.now(),
        };
        this.data.transactions.push(tx);

        this.addActivity('mint', userId, `+${amount} $SUDO`);
        await this.persist();

        return Response.json({ balance, transaction: tx });
      }

      // -------------------------------------------------------------------------
      // Place Bet
      // -------------------------------------------------------------------------
      if (path === '/bet' && method === 'POST') {
        const body = await request.json() as { userId: string; matchId: string; optionId: string; amount: number };
        const { userId, matchId, optionId, amount } = body;

        // Validate match exists and is open
        const match = this.data.matches.get(matchId);
        if (!match) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Match not found' } }, { status: 404 });
        }
        if (match.status !== 'open') {
          return Response.json({ error: { code: 'MATCH_CLOSED', message: 'Match is not accepting bets' } }, { status: 400 });
        }

        // Validate option exists
        const option = match.options.find(o => o.id === optionId);
        if (!option) {
          return Response.json({ error: { code: 'INVALID_OPTION', message: 'Invalid option' } }, { status: 400 });
        }

        // Check balance
        const balance = this.data.balances.get(userId) || this.createDefaultBalance(userId);
        if (balance.balance < amount) {
          return Response.json({ error: { code: 'INSUFFICIENT_FUNDS', message: 'Not enough $SUDO' } }, { status: 400 });
        }

        // Deduct from balance, add to locked
        const balanceBefore = balance.balance;
        balance.balance -= amount;
        balance.lockedBalance += amount;
        balance.lastUpdated = Date.now();
        this.data.balances.set(userId, balance);

        // Create bet
        const bet: Bet = {
          id: crypto.randomUUID(),
          userId,
          matchId,
          option: optionId,
          amount,
          odds: this.calculateOdds(match, optionId),
          status: 'pending',
          createdAt: Date.now(),
        };
        this.data.bets.set(bet.id, bet);

        // Update match pool
        option.totalBets += amount;
        match.totalPool += amount;
        this.recalculateOdds(match);
        this.data.matches.set(matchId, match);

        // Record transaction
        const tx: LedgerTransaction = {
          id: crypto.randomUUID(),
          type: 'bet',
          userId,
          amount: -amount,
          balanceBefore,
          balanceAfter: balance.balance,
          metadata: { betId: bet.id, matchId, optionId },
          timestamp: Date.now(),
        };
        this.data.transactions.push(tx);

        this.addActivity('bet', userId, `${amount} $SUDO on ${match.title}`);
        await this.persist();

        return Response.json({ bet, balance });
      }

      // -------------------------------------------------------------------------
      // Vote (Surface Layer - Free voting)
      // -------------------------------------------------------------------------
      if (path === '/vote' && method === 'POST') {
        const body = await request.json() as { matchId: string; optionId: string; fingerprint: string; timestamp: number };
        const { matchId, optionId } = body;

        const match = this.data.matches.get(matchId);
        if (!match) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Match not found' } }, { status: 404 });
        }

        // Initialize votes for match if needed
        if (!this.data.votes.has(matchId)) {
          this.data.votes.set(matchId, new Map());
        }
        const matchVotes = this.data.votes.get(matchId)!;

        // Increment vote count
        const currentVotes = matchVotes.get(optionId) || 0;
        matchVotes.set(optionId, currentVotes + 1);

        await this.persist();

        // Return updated vote counts
        const results: Record<string, number> = {};
        for (const [optId, count] of matchVotes) {
          results[optId] = count;
        }

        return Response.json({ matchId, votes: results });
      }

      // -------------------------------------------------------------------------
      // Get Votes
      // -------------------------------------------------------------------------
      if (path.startsWith('/votes/') && method === 'GET') {
        const matchId = path.split('/votes/')[1];
        const matchVotes = this.data.votes.get(matchId) || new Map();

        const results: Record<string, number> = {};
        let totalVotes = 0;
        for (const [optId, count] of matchVotes) {
          results[optId] = count;
          totalVotes += count;
        }

        return Response.json({ matchId, votes: results, totalVotes });
      }

      // -------------------------------------------------------------------------
      // Match Operations
      // -------------------------------------------------------------------------
      if (path === '/matches' && method === 'GET') {
        const matches = Array.from(this.data.matches.values());
        return Response.json(matches);
      }

      if (path === '/matches/all' && method === 'GET') {
        const matches = Array.from(this.data.matches.values());
        return Response.json(matches);
      }

      if (path === '/matches/public' && method === 'GET') {
        const matches = Array.from(this.data.matches.values())
          .filter(m => m.status === 'open' || m.status === 'locked')
          .map(m => ({
            id: m.id,
            title: m.title,
            options: m.options.map(o => ({ id: o.id, name: o.name, odds: o.odds })),
            status: m.status,
            totalPool: m.totalPool,
          }));
        return Response.json(matches);
      }

      if (path === '/matches/create' && method === 'POST') {
        const body = await request.json() as { title: string; options: { name: string }[]; startsAt?: number; endsAt?: number; createdBy?: string };
        const { title, options, createdBy } = body;

        const match: Match = {
          id: crypto.randomUUID(),
          title,
          options: options.map(o => ({
            id: crypto.randomUUID(),
            name: o.name,
            totalBets: 0,
            odds: options.length, // Start with equal odds
          })),
          status: 'open',
          totalPool: 0,
          createdAt: Date.now(),
        };

        this.data.matches.set(match.id, match);
        this.addActivity('match_created', createdBy || 'system', match.title);
        await this.persist();

        return Response.json(match);
      }

      if (path.match(/^\/matches\/[^/]+$/) && method === 'PUT') {
        const matchId = path.split('/matches/')[1];
        const match = this.data.matches.get(matchId);
        if (!match) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Match not found' } }, { status: 404 });
        }

        const updates = await request.json() as Partial<Match>;
        Object.assign(match, updates, { id: matchId }); // Don't allow ID change
        this.data.matches.set(matchId, match);
        await this.persist();

        return Response.json(match);
      }

      if (path.match(/^\/matches\/[^/]+\/resolve$/) && method === 'POST') {
        const matchId = path.split('/matches/')[1].split('/resolve')[0];
        const body = await request.json() as { winningOptionId: string };
        const { winningOptionId } = body;

        const match = this.data.matches.get(matchId);
        if (!match) {
          return Response.json({ error: { code: 'NOT_FOUND', message: 'Match not found' } }, { status: 404 });
        }

        match.status = 'resolved';
        match.winningOption = winningOptionId;
        match.resolvedAt = Date.now();
        this.data.matches.set(matchId, match);

        // Process winning bets
        const winnings = await this.processMatchResolution(matchId, winningOptionId);

        this.addActivity('match_resolved', 'system', `${match.title} - Winner: ${winningOptionId}`);
        await this.persist();

        return Response.json({ match, winnings });
      }

      if (path.match(/^\/match\/[^/]+\/public$/) && method === 'GET') {
        const matchId = path.split('/match/')[1].split('/public')[0];
        const match = this.data.matches.get(matchId);
        if (!match) {
          return Response.json({ error: 'Not found' }, { status: 404 });
        }
        return Response.json({
          id: match.id,
          title: match.title,
          options: match.options,
          status: match.status,
          totalPool: match.totalPool,
        });
      }

      // -------------------------------------------------------------------------
      // Stats & Activity
      // -------------------------------------------------------------------------
      if (path === '/stats' && method === 'GET') {
        const stats = {
          activeMatches: Array.from(this.data.matches.values()).filter(m => m.status === 'open').length,
          totalBets: this.data.bets.size,
          totalVolume: Array.from(this.data.matches.values()).reduce((sum, m) => sum + m.totalPool, 0),
          totalUsers: this.data.balances.size,
        };
        return Response.json(stats);
      }

      if (path === '/activity/recent' && method === 'GET') {
        const recent = this.data.activity.slice(-50).reverse();
        return Response.json(recent);
      }

      if (path === '/leaderboard' && method === 'GET') {
        const leaderboard = Array.from(this.data.balances.values())
          .sort((a, b) => b.balance - a.balance)
          .slice(0, 100)
          .map((b, i) => ({ rank: i + 1, userId: b.userId, balance: b.balance }));
        return Response.json(leaderboard);
      }

      // -------------------------------------------------------------------------
      // User Operations
      // -------------------------------------------------------------------------
      if (path === '/users' && method === 'GET') {
        const users = Array.from(this.data.balances.values()).map(b => ({
          id: b.userId,
          balance: b.balance,
          lockedBalance: b.lockedBalance,
          totalBets: Array.from(this.data.bets.values()).filter(bet => bet.userId === b.userId).length,
          createdAt: b.lastUpdated,
        }));
        return Response.json(users);
      }

      if (path.startsWith('/users/') && method === 'GET') {
        const userId = path.split('/users/')[1];
        const balance = this.data.balances.get(userId);
        if (!balance) {
          return Response.json({ error: 'Not found' }, { status: 404 });
        }
        const bets = Array.from(this.data.bets.values()).filter(b => b.userId === userId);
        return Response.json({ ...balance, bets });
      }

      // -------------------------------------------------------------------------
      // Transaction History
      // -------------------------------------------------------------------------
      if (path === '/transactions' && method === 'GET') {
        const limit = parseInt(url.searchParams.get('limit') || '100');
        const offset = parseInt(url.searchParams.get('offset') || '0');
        const transactions = this.data.transactions.slice(-limit - offset, -offset || undefined).reverse();
        return Response.json(transactions);
      }

      if (path.startsWith('/transactions/') && method === 'GET') {
        const userId = path.split('/transactions/')[1].split('?')[0];
        const limit = parseInt(url.searchParams.get('limit') || '100');
        const transactions = this.data.transactions
          .filter(t => t.userId === userId)
          .slice(-limit)
          .reverse();
        return Response.json(transactions);
      }

      return Response.json({ error: 'Not found' }, { status: 404 });

    } catch (error) {
      console.error('Ledger error:', error);
      return Response.json({ error: 'Internal error' }, { status: 500 });
    }
  }

  // ---------------------------------------------------------------------------
  // Helper Methods
  // ---------------------------------------------------------------------------
  private createDefaultBalance(userId: string): SudoBalance {
    const balance: SudoBalance = {
      userId,
      balance: 0,
      lockedBalance: 0,
      lastUpdated: Date.now(),
    };
    this.data.balances.set(userId, balance);
    return balance;
  }

  private calculateOdds(match: Match, optionId: string): number {
    const option = match.options.find(o => o.id === optionId);
    if (!option || match.totalPool === 0) return 1;
    return match.totalPool / (option.totalBets || 1);
  }

  private recalculateOdds(match: Match): void {
    if (match.totalPool === 0) return;
    for (const option of match.options) {
      option.odds = option.totalBets > 0 ? match.totalPool / option.totalBets : match.options.length;
    }
  }

  private async processMatchResolution(matchId: string, winningOptionId: string): Promise<{ winners: number; totalPayout: number }> {
    let winners = 0;
    let totalPayout = 0;

    for (const [betId, bet] of this.data.bets) {
      if (bet.matchId !== matchId || bet.status !== 'pending') continue;

      const balance = this.data.balances.get(bet.userId)!;
      balance.lockedBalance -= bet.amount;

      if (bet.option === winningOptionId) {
        // Winner - pay out
        const payout = Math.floor(bet.amount * bet.odds);
        const balanceBefore = balance.balance;
        balance.balance += payout;

        bet.status = 'won';
        bet.resolvedAt = Date.now();
        winners++;
        totalPayout += payout;

        // Record win transaction
        this.data.transactions.push({
          id: crypto.randomUUID(),
          type: 'win',
          userId: bet.userId,
          amount: payout,
          balanceBefore,
          balanceAfter: balance.balance,
          metadata: { betId, matchId },
          timestamp: Date.now(),
        });
      } else {
        // Loser
        bet.status = 'lost';
        bet.resolvedAt = Date.now();
      }

      this.data.bets.set(betId, bet);
      this.data.balances.set(bet.userId, balance);
    }

    return { winners, totalPayout };
  }

  private addActivity(type: string, userId: string, details?: string): void {
    this.data.activity.push({ type, userId, details, timestamp: Date.now() });
    // Keep only last 1000 activities
    if (this.data.activity.length > 1000) {
      this.data.activity = this.data.activity.slice(-1000);
    }
  }

  private async persist(): Promise<void> {
    const serializable = {
      balances: Object.fromEntries(this.data.balances),
      matches: Object.fromEntries(this.data.matches),
      bets: Object.fromEntries(this.data.bets),
      transactions: this.data.transactions.slice(-10000), // Keep last 10k transactions
      votes: Object.fromEntries(
        Array.from(this.data.votes.entries()).map(([k, v]) => [k, Object.fromEntries(v)])
      ),
      activity: this.data.activity,
    };
    await this.state.storage.put('data', serializable);
  }
}
