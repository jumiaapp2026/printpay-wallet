const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const PRINTPAY_API_KEY = process.env.PRINTPAY_API_KEY || "";
const STK_ENDPOINT = "https://printpay.co.ke/api/stk_push";

const botState = {
  running: false,
  numbers: [],
  amount: 10,
  currentIndex: 0,
  logs: [],
  inFlight: false,
};

function addLog(message) {
  const now = new Date().toTimeString().split(" ")[0];
  botState.logs.unshift(`[${now}] ${message}`);
  botState.logs = botState.logs.slice(0, 100);
}

async function sendStkPush(phoneNumber, amount) {
  if (!PRINTPAY_API_KEY) {
    return { ok: false, message: "Missing PRINTPAY_API_KEY environment variable." };
  }

  const formBody = new URLSearchParams({
    x_api_key: PRINTPAY_API_KEY,
    phone_number: phoneNumber,
    amount: String(parseInt(amount, 10)),
  }).toString();

  try {
    const response = await axios.post(STK_ENDPOINT, formBody, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 15000,
    });

    const data = response.data || {};
    if (data.status === "success") {
      return { ok: true, message: `Sent! Checkout ID: ${data.checkout_id || "N/A"}` };
    }
    return { ok: false, message: `API response: ${JSON.stringify(data)}` };
  } catch (err) {
    const detail = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    return { ok: false, message: `Request failed: ${detail}` };
  }
}

// Background loop checking every 3 seconds
setInterval(async () => {
  if (!botState.running || botState.inFlight || botState.numbers.length === 0) {
    return;
  }

  botState.inFlight = true;
  const idx = botState.currentIndex % botState.numbers.length;
  const phone = botState.numbers[idx];
  const amount = botState.amount;
  botState.currentIndex += 1;

  const result = await sendStkPush(phone, amount);
  const label = result.ok ? "SUCCESS" : "FAILED";
  addLog(`${label} -> ${phone} (KES ${amount}): ${result.message}`);
  botState.inFlight = false;
}, 3000);

app.get("/", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PrintPay STK Bot (Node.js)</title>
  <style>
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      max-width: 680px;
      margin: 40px auto;
      padding: 0 20px;
    }
    .card {
      background: #1e293b;
      border-radius: 10px;
      padding: 24px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      margin-bottom: 20px;
    }
    h1 { margin-top: 0; font-size: 1.5rem; }
    label { display: block; margin-bottom: 6px; font-weight: 600; font-size: 0.9rem; color: #cbd5e1; }
    textarea, input {
      width: 100%;
      box-sizing: border-box;
      background: #0f172a;
      border: 1px solid #334155;
      color: #f8fafc;
      border-radius: 6px;
      padding: 10px;
      font-size: 0.95rem;
      margin-bottom: 16px;
    }
    .controls { display: flex; gap: 12px; align-items: center; }
    button {
      padding: 10px 20px;
      border: none;
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
      font-size: 0.95rem;
    }
    .btn-start { background: #10b981; color: #064e3b; }
    .btn-start:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-stop { background: #ef4444; color: #fff; }
    .btn-stop:disabled { opacity: 0.5; cursor: not-allowed; }
    .badge {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 700;
      margin-left: auto;
    }
    .badge-running { background: #065f46; color: #34d399; }
    .badge-stopped { background: #334155; color: #94a3b8; }
    .warning {
      background: #7f1d1d;
      color: #fecaca;
      padding: 10px 14px;
      border-radius: 6px;
      margin-bottom: 16px;
      font-size: 0.9rem;
    }
    .logs {
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 6px;
      padding: 12px;
      height: 260px;
      overflow-y: auto;
      font-family: monospace;
      font-size: 0.85rem;
      line-height: 1.5;
    }
    .log-line { border-bottom: 1px solid #0f172a; padding: 4px 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>PrintPay Wallet STK Bot (Node.js)</h1>
    <div id="keyWarning" class="warning" style="display:none;">
      Warning: <code>PRINTPAY_API_KEY</code> is not set in Render environment variables.
    </div>

    <label for="numbers">Mobile Numbers (one per line or comma-separated)</label>
    <textarea id="numbers" rows="5" placeholder="0712345678&#10;254798765432"></textarea>

    <label for="amount">Amount per STK Push (KES)</label>
    <input type="number" id="amount" value="10" min="1" />

    <div class="controls">
      <button id="startBtn" class="btn-start" onclick="startBot()">Start Bot (3s interval)</button>
      <button id="stopBtn" class="btn-stop" onclick="stopBot()" disabled>Stop Bot</button>
      <span id="statusBadge" class="badge badge-stopped">STOPPED</span>
    </div>
  </div>

  <div class="card">
    <label>Live Activity Logs</label>
    <div id="logs" class="logs">Waiting to start...</div>
  </div>

  <script>
    async function startBot() {
      const numbers = document.getElementById("numbers").value;
      const amount = document.getElementById("amount").value;
      const res = await fetch("/api/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numbers, amount })
      });
      const data = await res.json();
      if (!data.ok) {
        alert(data.error || "Failed to start bot");
      }
      refreshStatus();
    }

    async function stopBot() {
      await fetch("/api/stop", { method: "POST" });
      refreshStatus();
    }

    async function refreshStatus() {
      try {
        const res = await fetch("/api/status");
        const data = await res.json();

        document.getElementById("keyWarning").style.display = data.apiKeyConfigured ? "none" : "block";
        document.getElementById("startBtn").disabled = data.running;
        document.getElementById("stopBtn").disabled = !data.running;

        const badge = document.getElementById("statusBadge");
        badge.textContent = data.running ? "RUNNING" : "STOPPED";
        badge.className = data.running ? "badge badge-running" : "badge badge-stopped";

        const logsDiv = document.getElementById("logs");
        if (data.logs.length > 0) {
          logsDiv.innerHTML = data.logs.map(line => \`<div class="log-line">\${line}</div>\`).join("");
        }
      } catch (err) {
        console.error(err);
      }
    }

    setInterval(refreshStatus, 2000);
    refreshStatus();
  </script>
</body>
</html>`);
});

app.post("/api/start", (req, res) => {
  const { numbers = "", amount = 10 } = req.body || {};

  const parsed = String(numbers)
    .replace(/,/g, "\n")
    .split(/\r?\n/)
    .map((n) => n.trim())
    .filter(Boolean);

  if (parsed.length === 0) {
    return res.status(400).json({ ok: false, error: "Enter at least one phone number." });
  }

  const parsedAmount = parseInt(amount, 10);
  if (!Number.isInteger(parsedAmount) || parsedAmount < 1) {
    return res.status(400).json({ ok: false, error: "Amount must be a positive integer." });
  }

  botState.numbers = parsed;
  botState.amount = parsedAmount;
  botState.currentIndex = 0;
  botState.running = true;
  addLog(`Bot STARTED for ${parsed.length} number(s) at KES ${parsedAmount} every 3s.`);

  return res.json({ ok: true });
});

app.post("/api/stop", (_req, res) => {
  botState.running = false;
  addLog("Bot STOPPED by user.");
  return res.json({ ok: true });
});

app.get("/api/status", (_req, res) => {
  return res.json({
    running: botState.running,
    numbersCount: botState.numbers.length,
    amount: botState.amount,
    logs: botState.logs,
    apiKeyConfigured: Boolean(PRINTPAY_API_KEY),
  });
});

app.listen(PORT, () => {
  console.log(`PrintPay Node.js STK bot listening on port ${PORT}`);
});
