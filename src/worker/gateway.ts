// =============================================================================
// DEATH MATCH - 404 Gateway (Interactive Terminal)
// =============================================================================
// This is NOT a standard 404 page. It's an interactive terminal interface.
// If the user inputs the correct key, they breach the Surface layer.
// =============================================================================

import type { Context } from 'hono';
import type { Env, PurgeAlert } from '../types';
import { createSession, createSessionCookie } from './bouncer';
import { firePurgeAlert } from '../lib/webhook';

// -----------------------------------------------------------------------------
// Gateway Handler
// -----------------------------------------------------------------------------
export async function gatewayHandler(c: Context<{ Bindings: Env }>): Promise<Response> {
  const url = new URL(c.req.url);
  const method = c.req.method;

  // POST request = terminal command submission
  if (method === 'POST') {
    return handleTerminalCommand(c);
  }

  // GET request = render terminal interface
  return c.html(renderTerminalHTML(url.pathname), 404, {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  });
}

// -----------------------------------------------------------------------------
// Terminal Command Handler
// -----------------------------------------------------------------------------
async function handleTerminalCommand(c: Context<{ Bindings: Env }>): Promise<Response> {
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const userAgent = c.req.header('User-Agent') || 'unknown';

  let command: string;
  try {
    const body = await c.req.json();
    command = (body.command || '').trim();
  } catch {
    return c.json({ success: false, output: 'Invalid request format' }, 400);
  }

  // Log all gateway attempts (for security monitoring)
  console.log(`Gateway attempt from ${ip}: "${command}"`);

  // Check for the magic key
  if (command === 'sudo' || command.toLowerCase() === c.env.SUDO_KEY?.toLowerCase()) {
    // BREACH DETECTED - Create session and fire alert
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
        command,
        path: c.req.url,
        sessionToken: session.token.substring(0, 8) + '...',
      },
    };

    // Don't await - fire and forget for near-zero latency
    c.executionCtx.waitUntil(firePurgeAlert(alert, c.env));

    return c.json({
      success: true,
      output: `
ACCESS GRANTED
==============
Session token generated.
Redirecting to Deep Layer...

> Session ID: ${session.token.substring(0, 8)}...
> Expires: ${new Date(session.expiresAt).toISOString()}
> Layer: DEEP
      `.trim(),
      redirect: '/deep',
      token: session.token,
    }, 200, {
      'Set-Cookie': createSessionCookie(session.token),
    });
  }

  // Handle other terminal commands (easter eggs, decoys)
  const response = processTerminalCommand(command);

  return c.json({
    success: false,
    output: response,
  }, 200);
}

// -----------------------------------------------------------------------------
// Terminal Command Processing
// -----------------------------------------------------------------------------
function processTerminalCommand(command: string): string {
  const cmd = command.toLowerCase().trim();

  // Empty command
  if (!cmd) {
    return 'Type a command and press Enter.';
  }

  // Common commands (decoys and easter eggs)
  const commands: Record<string, string> = {
    'help': `
Available commands:
  help     - Show this message
  whoami   - Display current user
  ls       - List directory contents
  pwd      - Print working directory
  clear    - Clear terminal
  exit     - Exit terminal
  ???      - [REDACTED]
    `.trim(),

    'whoami': 'guest@surface',

    'ls': `
drwxr-xr-x  gallery/
drwxr-xr-x  assets/
-rw-r--r--  index.html
-rw-------  .deep/        [PERMISSION DENIED]
    `.trim(),

    'pwd': '/var/www/aideathmatch/public',

    'clear': '[CLEAR]',

    'exit': 'You cannot escape.',

    'cat .deep': 'Permission denied. Nice try.',
    'cd .deep': 'Permission denied.',
    'rm -rf': 'Lol. No.',

    'id': 'uid=1000(guest) gid=1000(surface) groups=1000(surface)',

    'uname -a': 'DeathMatch 1.0.0 x86_64 CloudflareWorker',

    'ping': 'PING aideathmatch.com: 0.001ms (edge)',

    'hack': 'Hacking... Just kidding. That\'s not how this works.',

    'admin': 'Access denied. Admin interface requires elevation.',

    'root': 'This incident will be reported.',

    'password': 'Password is not "password". Nice try though.',

    '42': 'The answer to life, the universe, and everything. But not the key.',

    'please': 'Manners won\'t help you here.',

    'hello': 'Hello, Surface dweller.',

    'hi': 'Greetings.',

    'what': 'What what?',

    'why': 'Why not?',

    'how': 'Figure it out.',

    'secret': 'If I told you, it wouldn\'t be a secret.',

    'deep': 'The Deep Layer exists. But you need elevation.',

    'surface': 'You are on the Surface. Look deeper.',

    'hint': 'Some users have more privileges than others.',
  };

  if (commands[cmd]) {
    return commands[cmd];
  }

  // Check for partial matches
  for (const [key, response] of Object.entries(commands)) {
    if (cmd.includes(key) || key.includes(cmd)) {
      return response;
    }
  }

  // Unknown command
  return `Command not found: ${command}\nType 'help' for available commands.`;
}

// -----------------------------------------------------------------------------
// Terminal HTML Renderer
// -----------------------------------------------------------------------------
function renderTerminalHTML(attemptedPath: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>404 // DEATH MATCH</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      background: #0a0a0a;
      color: #00ff00;
      font-family: 'Courier New', monospace;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      padding: 20px;
      overflow: hidden;
    }

    .terminal {
      flex: 1;
      display: flex;
      flex-direction: column;
      max-width: 900px;
      width: 100%;
      margin: 0 auto;
    }

    .header {
      border: 1px solid #00ff00;
      padding: 10px;
      margin-bottom: 20px;
      text-align: center;
    }

    .header h1 {
      font-size: 14px;
      letter-spacing: 2px;
    }

    .output {
      flex: 1;
      overflow-y: auto;
      padding: 10px 0;
      font-size: 14px;
      line-height: 1.6;
    }

    .output-line {
      white-space: pre-wrap;
      word-break: break-all;
    }

    .output-line.error {
      color: #ff4444;
    }

    .output-line.success {
      color: #44ff44;
    }

    .output-line.system {
      color: #888;
    }

    .input-line {
      display: flex;
      align-items: center;
      padding: 10px 0;
      border-top: 1px solid #333;
    }

    .prompt {
      color: #00ff00;
      margin-right: 8px;
      white-space: nowrap;
    }

    .input {
      flex: 1;
      background: transparent;
      border: none;
      color: #00ff00;
      font-family: inherit;
      font-size: 14px;
      outline: none;
      caret-color: #00ff00;
    }

    .cursor {
      display: inline-block;
      width: 8px;
      height: 14px;
      background: #00ff00;
      animation: blink 1s infinite;
    }

    @keyframes blink {
      0%, 50% { opacity: 1; }
      51%, 100% { opacity: 0; }
    }

    .scanline {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      pointer-events: none;
      background: repeating-linear-gradient(
        0deg,
        rgba(0, 0, 0, 0.15),
        rgba(0, 0, 0, 0.15) 1px,
        transparent 1px,
        transparent 2px
      );
      z-index: 1000;
    }

    .glow {
      text-shadow: 0 0 5px #00ff00, 0 0 10px #00ff00;
    }

    /* Scrollbar */
    ::-webkit-scrollbar {
      width: 8px;
    }
    ::-webkit-scrollbar-track {
      background: #111;
    }
    ::-webkit-scrollbar-thumb {
      background: #00ff00;
    }
  </style>
</head>
<body>
  <div class="scanline"></div>

  <div class="terminal">
    <div class="header">
      <h1 class="glow">// DEATH MATCH TERMINAL v1.0 //</h1>
    </div>

    <div class="output" id="output">
      <div class="output-line system">Initializing terminal...</div>
      <div class="output-line system">Connection established.</div>
      <div class="output-line system">---</div>
      <div class="output-line error">ERROR 404: Path not found: ${escapeHtml(attemptedPath)}</div>
      <div class="output-line system">---</div>
      <div class="output-line">Welcome to the Death Match gateway.</div>
      <div class="output-line">You are on the Surface layer.</div>
      <div class="output-line system">Type 'help' for available commands.</div>
      <div class="output-line system">---</div>
    </div>

    <div class="input-line">
      <span class="prompt glow">guest@surface:~$</span>
      <input type="text" class="input" id="commandInput" autofocus autocomplete="off" spellcheck="false">
    </div>
  </div>

  <script>
    const output = document.getElementById('output');
    const input = document.getElementById('commandInput');
    const commandHistory = [];
    let historyIndex = -1;

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    function addOutput(text, className = '') {
      const line = document.createElement('div');
      line.className = 'output-line ' + className;
      line.textContent = text;
      output.appendChild(line);
      output.scrollTop = output.scrollHeight;
    }

    async function executeCommand(command) {
      if (!command.trim()) return;

      // Add to history
      commandHistory.push(command);
      historyIndex = commandHistory.length;

      // Show command in output
      addOutput('guest@surface:~$ ' + command);

      // Clear command check
      if (command.toLowerCase() === 'clear') {
        output.innerHTML = '';
        return;
      }

      try {
        const response = await fetch(window.location.href, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command }),
        });

        const data = await response.json();

        if (data.success && data.redirect) {
          // ACCESS GRANTED - Redirect to Deep Layer
          addOutput(data.output, 'success');

          setTimeout(() => {
            window.location.href = data.redirect;
          }, 2000);
        } else {
          addOutput(data.output || 'Unknown response');
        }
      } catch (error) {
        addOutput('Connection error. Try again.', 'error');
      }
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const command = input.value;
        input.value = '';
        executeCommand(command);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (historyIndex > 0) {
          historyIndex--;
          input.value = commandHistory[historyIndex];
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (historyIndex < commandHistory.length - 1) {
          historyIndex++;
          input.value = commandHistory[historyIndex];
        } else {
          historyIndex = commandHistory.length;
          input.value = '';
        }
      }
    });

    // Keep focus on input
    document.addEventListener('click', () => input.focus());
    input.focus();
  </script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
