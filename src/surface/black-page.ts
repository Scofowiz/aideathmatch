// =============================================================================
// DEATH MATCH - The Black Page (Surface Layer Landing)
// =============================================================================
// Raw HTML for speed. No frameworks. Just raw code.
// The terminal aesthetic - minimal, mysterious, inviting
// =============================================================================

export const blackPageHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="AI DEATH MATCH - GENESIS IS COMING">
    <meta name="theme-color" content="#000000">
    <title>AI DEATH MATCH</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            background-color: #000;
            color: #0f0;
            font-family: 'Courier New', Courier, monospace;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            overflow: hidden;
        }

        .terminal {
            width: 100%;
            max-width: 700px;
            padding: 30px;
        }

        .line {
            margin-bottom: 8px;
            opacity: 0;
            animation: fadeIn 0.5s ease forwards;
        }

        .line:nth-child(1) { animation-delay: 0.2s; }
        .line:nth-child(2) { animation-delay: 0.6s; }
        .line:nth-child(3) { animation-delay: 1.0s; }
        .line:nth-child(4) { animation-delay: 1.4s; }
        .line:nth-child(5) { animation-delay: 1.8s; }

        @keyframes fadeIn {
            to { opacity: 1; }
        }

        .highlight {
            color: #fff;
        }

        .blue {
            color: #00bfff;
        }

        .red {
            color: #ff4444;
        }

        .dim {
            color: #555;
        }

        .input-line {
            display: flex;
            align-items: center;
            margin-top: 25px;
            opacity: 0;
            animation: fadeIn 0.5s ease 2.2s forwards;
        }

        .prompt {
            color: #0f0;
            margin-right: 8px;
            white-space: nowrap;
        }

        .cursor {
            display: inline-block;
            width: 10px;
            height: 18px;
            background: #0f0;
            animation: blink 1s step-end infinite;
            vertical-align: middle;
            margin-left: 2px;
        }

        @keyframes blink {
            50% { opacity: 0; }
        }

        input {
            background: transparent;
            border: none;
            color: #0f0;
            font-family: inherit;
            font-size: 1.1rem;
            flex: 1;
            outline: none;
            caret-color: transparent;
        }

        input::placeholder {
            color: #333;
        }

        .response {
            margin-top: 20px;
            padding: 15px;
            border: 1px solid;
            display: none;
            animation: glitch 0.3s ease;
        }

        .response.success {
            border-color: #0f0;
            color: #0f0;
        }

        .response.breach {
            border-color: #ff0000;
            color: #ff0000;
            background: rgba(255, 0, 0, 0.1);
            animation: pulse 0.5s ease infinite alternate;
        }

        .response.error {
            border-color: #ff4444;
            color: #ff4444;
        }

        @keyframes glitch {
            0%, 100% { transform: translate(0); }
            20% { transform: translate(-2px, 2px); }
            40% { transform: translate(2px, -2px); }
            60% { transform: translate(-2px, -2px); }
            80% { transform: translate(2px, 2px); }
        }

        @keyframes pulse {
            from { box-shadow: 0 0 5px #ff0000; }
            to { box-shadow: 0 0 20px #ff0000, 0 0 40px #ff0000; }
        }

        .scanlines {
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

        .vignette {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            pointer-events: none;
            background: radial-gradient(ellipse at center, transparent 0%, rgba(0,0,0,0.5) 100%);
            z-index: 999;
        }

        /* Loading state */
        .loading input {
            pointer-events: none;
        }

        .loading .cursor {
            animation: none;
            opacity: 0.5;
        }

        /* Submission animation */
        @keyframes submit {
            0% { transform: translateX(0); }
            50% { transform: translateX(5px); opacity: 0.5; }
            100% { transform: translateX(0); opacity: 1; }
        }

        .submitted {
            animation: submit 0.3s ease;
        }
    </style>
</head>
<body>
    <div class="scanlines"></div>
    <div class="vignette"></div>

    <div class="terminal">
        <div id="log">
            <p class="line"><span class="dim">&gt;</span> INITIALIZING PROTOCOL...</p>
            <p class="line"><span class="dim">&gt;</span> GENESIS IS COMING.</p>
            <p class="line"><span class="dim">&gt;</span> <span class="blue">BLUE: QUANTUM</span> // <span class="red">RED: CORPORATE</span></p>
            <p class="line"><span class="dim">&gt;</span> <span class="highlight">CHOOSE YOUR REALITY.</span></p>
            <p class="line dim">&gt; ...</p>
        </div>

        <div class="input-line" id="inputContainer">
            <span class="prompt">&gt; enter_access_code</span>
            <input type="text" id="cmd" autofocus autocomplete="off" spellcheck="false" placeholder="">
            <span class="cursor" id="cursor"></span>
        </div>

        <div class="response" id="response"></div>
    </div>

    <script>
        const input = document.getElementById('cmd');
        const responseDiv = document.getElementById('response');
        const inputContainer = document.getElementById('inputContainer');
        const cursor = document.getElementById('cursor');
        let isProcessing = false;

        // Focus management
        document.addEventListener('click', () => input.focus());
        input.focus();

        // Handle input
        input.addEventListener('keydown', async (e) => {
            if (e.key === 'Enter' && !isProcessing) {
                const val = input.value.trim();
                if (!val) return;

                isProcessing = true;
                inputContainer.classList.add('loading');
                input.disabled = true;

                try {
                    const res = await fetch('/api/enter', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ input: val })
                    });

                    const data = await res.json();
                    responseDiv.style.display = 'block';

                    if (data.status === 'BREACH') {
                        responseDiv.className = 'response breach';
                        responseDiv.innerHTML = '> ' + data.message;
                        // Optionally redirect to deep layer after delay
                        if (data.redirect) {
                            setTimeout(() => {
                                window.location.href = data.redirect;
                            }, 3000);
                        }
                    } else if (data.status === 'SUCCESS') {
                        responseDiv.className = 'response success';
                        responseDiv.innerHTML = '> ' + data.message;
                        input.value = '';
                        input.placeholder = 'REGISTERED';
                    } else {
                        responseDiv.className = 'response error';
                        responseDiv.innerHTML = '> ' + (data.message || 'INVALID_SYNTAX');
                        input.value = '';
                    }
                } catch (err) {
                    responseDiv.style.display = 'block';
                    responseDiv.className = 'response error';
                    responseDiv.innerHTML = '> SYSTEM_FAILURE';
                }

                isProcessing = false;
                inputContainer.classList.remove('loading');
                input.disabled = false;
                input.focus();
            }
        });

        // Visual feedback while typing
        input.addEventListener('input', () => {
            if (responseDiv.style.display === 'block' &&
                !responseDiv.classList.contains('breach')) {
                responseDiv.style.display = 'none';
            }
        });

        // Easter egg: Konami code
        let konamiCode = [];
        const konamiSequence = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

        document.addEventListener('keydown', (e) => {
            konamiCode.push(e.key);
            konamiCode = konamiCode.slice(-10);

            if (konamiCode.join(',') === konamiSequence.join(',')) {
                document.body.style.filter = 'hue-rotate(180deg)';
                setTimeout(() => {
                    document.body.style.filter = '';
                }, 3000);
            }
        });
    </script>
</body>
</html>`;
