// =============================================================================
// DEATH MATCH - Deep Layer Renderer
// =============================================================================
// Edge-side rendering of the admin dashboard
// No page reload required - instant transition from Surface
// =============================================================================

import type { Env, LayerContext } from '../types';

// -----------------------------------------------------------------------------
// Dashboard HTML Renderer
// -----------------------------------------------------------------------------
export async function renderDeepDashboard(ctx: LayerContext, env: Env): Promise<string> {
  const isAdmin = ctx.session?.userId === 'admin';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>DEEP LAYER // DEATH MATCH</title>
  <style>
    :root {
      --bg-primary: #0a0a0f;
      --bg-secondary: #12121a;
      --bg-tertiary: #1a1a25;
      --accent: #ff3366;
      --accent-glow: rgba(255, 51, 102, 0.3);
      --text-primary: #ffffff;
      --text-secondary: #888899;
      --border: #2a2a3a;
      --success: #00ff88;
      --warning: #ffaa00;
      --error: #ff4444;
    }

    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      background: var(--bg-primary);
      color: var(--text-primary);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      min-height: 100vh;
      overflow-x: hidden;
    }

    .deep-container {
      display: flex;
      min-height: 100vh;
    }

    /* Sidebar */
    .sidebar {
      width: 260px;
      background: var(--bg-secondary);
      border-right: 1px solid var(--border);
      padding: 20px;
      display: flex;
      flex-direction: column;
    }

    .logo {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 2px;
      color: var(--accent);
      padding: 15px 0;
      border-bottom: 1px solid var(--border);
      margin-bottom: 20px;
    }

    .nav-item {
      display: flex;
      align-items: center;
      padding: 12px 15px;
      color: var(--text-secondary);
      text-decoration: none;
      border-radius: 8px;
      margin-bottom: 5px;
      transition: all 0.2s;
      cursor: pointer;
    }

    .nav-item:hover {
      background: var(--bg-tertiary);
      color: var(--text-primary);
    }

    .nav-item.active {
      background: var(--accent);
      color: white;
    }

    .nav-item svg {
      width: 18px;
      height: 18px;
      margin-right: 10px;
    }

    .user-info {
      margin-top: auto;
      padding: 15px;
      background: var(--bg-tertiary);
      border-radius: 8px;
    }

    .user-role {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: ${isAdmin ? 'var(--accent)' : 'var(--success)'};
      margin-bottom: 5px;
    }

    .user-id {
      font-size: 14px;
      color: var(--text-primary);
    }

    /* Main Content */
    .main-content {
      flex: 1;
      padding: 30px;
      overflow-y: auto;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 30px;
    }

    .page-title {
      font-size: 24px;
      font-weight: 600;
    }

    .header-actions {
      display: flex;
      gap: 10px;
    }

    .btn {
      padding: 10px 20px;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s;
    }

    .btn-primary {
      background: var(--accent);
      color: white;
    }

    .btn-primary:hover {
      box-shadow: 0 0 20px var(--accent-glow);
    }

    .btn-secondary {
      background: var(--bg-tertiary);
      color: var(--text-primary);
      border: 1px solid var(--border);
    }

    /* Stats Grid */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      margin-bottom: 30px;
    }

    .stat-card {
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }

    .stat-label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--text-secondary);
      margin-bottom: 10px;
    }

    .stat-value {
      font-size: 28px;
      font-weight: 700;
    }

    .stat-change {
      font-size: 12px;
      margin-top: 5px;
    }

    .stat-change.positive {
      color: var(--success);
    }

    .stat-change.negative {
      color: var(--error);
    }

    /* Tables */
    .table-container {
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }

    .table-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 20px;
      border-bottom: 1px solid var(--border);
    }

    .table-title {
      font-size: 16px;
      font-weight: 600;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th, td {
      padding: 15px 20px;
      text-align: left;
      border-bottom: 1px solid var(--border);
    }

    th {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--text-secondary);
      font-weight: 500;
    }

    tr:hover {
      background: var(--bg-tertiary);
    }

    .status-badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 500;
    }

    .status-open {
      background: rgba(0, 255, 136, 0.1);
      color: var(--success);
    }

    .status-locked {
      background: rgba(255, 170, 0, 0.1);
      color: var(--warning);
    }

    .status-resolved {
      background: rgba(136, 136, 153, 0.1);
      color: var(--text-secondary);
    }

    /* Loading State */
    .loading {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 50px;
    }

    .spinner {
      width: 40px;
      height: 40px;
      border: 3px solid var(--border);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* Notifications */
    .notification {
      position: fixed;
      bottom: 20px;
      right: 20px;
      padding: 15px 20px;
      border-radius: 8px;
      background: var(--bg-secondary);
      border: 1px solid var(--border);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
      animation: slideIn 0.3s ease;
    }

    @keyframes slideIn {
      from {
        transform: translateX(100%);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }

    /* Deep Layer Indicator */
    .layer-indicator {
      position: fixed;
      top: 10px;
      right: 10px;
      padding: 5px 10px;
      background: var(--accent);
      color: white;
      font-size: 10px;
      letter-spacing: 2px;
      border-radius: 4px;
      animation: pulse 2s ease-in-out infinite;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.7; }
    }
  </style>
</head>
<body>
  <div class="layer-indicator">DEEP LAYER</div>

  <div class="deep-container">
    <aside class="sidebar">
      <div class="logo">// DEATH MATCH</div>

      <nav>
        <a class="nav-item active" data-page="dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="7" height="7"/>
            <rect x="14" y="3" width="7" height="7"/>
            <rect x="14" y="14" width="7" height="7"/>
            <rect x="3" y="14" width="7" height="7"/>
          </svg>
          Dashboard
        </a>
        <a class="nav-item" data-page="matches">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 6v6l4 2"/>
          </svg>
          Matches
        </a>
        <a class="nav-item" data-page="economy">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="1" x2="12" y2="23"/>
            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
          </svg>
          Economy
        </a>
        ${isAdmin ? `
        <a class="nav-item" data-page="users">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          Users
        </a>
        <a class="nav-item" data-page="waitlist">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
          </svg>
          Waitlist
        </a>
        ` : ''}
      </nav>

      <div class="user-info">
        <div class="user-role">${isAdmin ? 'ADMINISTRATOR' : 'POWER USER'}</div>
        <div class="user-id">${ctx.session?.userId || 'Unknown'}</div>
      </div>
    </aside>

    <main class="main-content" id="main-content">
      <div class="loading">
        <div class="spinner"></div>
      </div>
    </main>
  </div>

  <script>
    const API_BASE = '/api/deep';
    let currentPage = 'dashboard';

    // Initialize
    document.addEventListener('DOMContentLoaded', () => {
      loadPage('dashboard');
      setupNavigation();
    });

    function setupNavigation() {
      document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          const page = item.dataset.page;
          if (page) {
            document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
            item.classList.add('active');
            loadPage(page);
          }
        });
      });
    }

    async function loadPage(page) {
      currentPage = page;
      const main = document.getElementById('main-content');
      main.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

      try {
        switch (page) {
          case 'dashboard':
            await renderDashboard();
            break;
          case 'matches':
            await renderMatches();
            break;
          case 'economy':
            await renderEconomy();
            break;
          case 'users':
            await renderUsers();
            break;
          case 'waitlist':
            await renderWaitlist();
            break;
          default:
            main.innerHTML = '<p>Page not found</p>';
        }
      } catch (error) {
        main.innerHTML = '<p>Error loading page: ' + error.message + '</p>';
      }
    }

    async function fetchAPI(endpoint) {
      const response = await fetch(API_BASE + endpoint);
      const data = await response.json();
      if (!data.success) throw new Error(data.error?.message || 'API Error');
      return data.data;
    }

    async function renderDashboard() {
      const data = await fetchAPI('/dashboard');
      const main = document.getElementById('main-content');

      main.innerHTML = \`
        <div class="header">
          <h1 class="page-title">Dashboard</h1>
          <div class="header-actions">
            <button class="btn btn-secondary" onclick="location.reload()">Refresh</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Active Matches</div>
            <div class="stat-value">\${data.stats?.activeMatches || 0}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Bets</div>
            <div class="stat-value">\${data.stats?.totalBets || 0}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">$SUDO in Play</div>
            <div class="stat-value">\${(data.stats?.totalVolume || 0).toLocaleString()}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Users</div>
            <div class="stat-value">\${data.stats?.totalUsers || 0}</div>
          </div>
        </div>

        <div class="table-container">
          <div class="table-header">
            <h3 class="table-title">Recent Activity</h3>
          </div>
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>User</th>
                <th>Details</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              \${(data.recentActivity || []).map(activity => \`
                <tr>
                  <td>\${activity.type}</td>
                  <td>\${activity.userId}</td>
                  <td>\${activity.details || '-'}</td>
                  <td>\${new Date(activity.timestamp).toLocaleString()}</td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    async function renderMatches() {
      const data = await fetchAPI('/dashboard');
      const main = document.getElementById('main-content');

      main.innerHTML = \`
        <div class="header">
          <h1 class="page-title">Matches</h1>
          <div class="header-actions">
            <button class="btn btn-primary" onclick="showCreateMatch()">Create Match</button>
          </div>
        </div>

        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Status</th>
                <th>Total Pool</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              \${(data.matches || []).map(match => \`
                <tr>
                  <td>\${match.title}</td>
                  <td><span class="status-badge status-\${match.status}">\${match.status}</span></td>
                  <td>\${match.totalPool?.toLocaleString() || 0} $SUDO</td>
                  <td>\${new Date(match.createdAt).toLocaleDateString()}</td>
                  <td>
                    <button class="btn btn-secondary" onclick="viewMatch('\${match.id}')">View</button>
                  </td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    async function renderEconomy() {
      const transactions = await fetchAPI('/economy/transactions');
      const main = document.getElementById('main-content');

      main.innerHTML = \`
        <div class="header">
          <h1 class="page-title">Economy</h1>
        </div>

        <div class="table-container">
          <div class="table-header">
            <h3 class="table-title">Recent Transactions</h3>
          </div>
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>User</th>
                <th>Amount</th>
                <th>Balance After</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              \${(transactions || []).map(tx => \`
                <tr>
                  <td>\${tx.type}</td>
                  <td>\${tx.userId}</td>
                  <td>\${tx.amount > 0 ? '+' : ''}\${tx.amount} $SUDO</td>
                  <td>\${tx.balanceAfter} $SUDO</td>
                  <td>\${new Date(tx.timestamp).toLocaleString()}</td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    async function renderUsers() {
      const users = await fetchAPI('/users');
      const main = document.getElementById('main-content');

      main.innerHTML = \`
        <div class="header">
          <h1 class="page-title">Users</h1>
        </div>

        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>User ID</th>
                <th>Balance</th>
                <th>Total Bets</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              \${(users || []).map(user => \`
                <tr>
                  <td>\${user.id}</td>
                  <td>\${user.balance?.toLocaleString() || 0} $SUDO</td>
                  <td>\${user.totalBets || 0}</td>
                  <td>\${new Date(user.createdAt).toLocaleDateString()}</td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    async function renderWaitlist() {
      const data = await fetchAPI('/waitlist');
      const main = document.getElementById('main-content');

      main.innerHTML = \`
        <div class="header">
          <h1 class="page-title">Waitlist</h1>
          <div class="header-actions">
            <span style="color: var(--text-secondary);">\${data.total || 0} subscribers</span>
          </div>
        </div>

        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Signed Up</th>
              </tr>
            </thead>
            <tbody>
              \${(data.entries || []).map(entry => \`
                <tr>
                  <td>\${entry.email}</td>
                  <td>\${new Date(entry.timestamp).toLocaleString()}</td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    function showCreateMatch() {
      alert('Create Match modal - implement as needed');
    }

    function viewMatch(id) {
      alert('View Match ' + id + ' - implement as needed');
    }

    function showNotification(message, type = 'info') {
      const notification = document.createElement('div');
      notification.className = 'notification';
      notification.textContent = message;
      document.body.appendChild(notification);
      setTimeout(() => notification.remove(), 3000);
    }
  </script>
</body>
</html>`;
}
