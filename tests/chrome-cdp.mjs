import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

function chromePath() {
  for (const candidate of CHROME_CANDIDATES) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  throw new Error("Chrome/Edge executable not found");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CdpPage {
  constructor(ws, sessionId = null) {
    this.ws = ws;
    this.sessionId = sessionId;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ws.addEventListener("message", (event) => this.#onMessage(event));
  }

  #onMessage(event) {
    const message = JSON.parse(typeof event.data === "string" ? event.data : event.data.toString());
    if (message.id && this.pending.has(message.id)) {
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)));
      else resolve(message.result);
      return;
    }
    const method = message.method;
    if (!method) return;
    const handlers = this.listeners.get(method) || [];
    for (const handler of handlers) handler(message.params || {}, message);
  }

  on(method, handler) {
    const list = this.listeners.get(method) || [];
    list.push(handler);
    this.listeners.set(method, list);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (this.sessionId) payload.sessionId = this.sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 30000);
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Runtime.evaluate failed");
    }
    return result.result?.value;
  }

  async waitFor(expression, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const value = await this.evaluate(expression);
      if (value) return value;
      await sleep(150);
    }
    throw new Error(`waitFor timeout: ${expression}`);
  }

  async goto(url) {
    await this.send("Page.navigate", { url });
    await this.waitFor("document.readyState === 'complete' || document.readyState === 'interactive'");
  }
}

export async function launchBrowser() {
  const userDataDir = mkdtempSync(path.join(tmpdir(), "ikahive-cdp-"));
  const portFile = path.join(userDataDir, "DevToolsActivePort");
  const child = spawn(
    chromePath(),
    [
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "--headless=new",
      "--disable-gpu",
      ...(process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--autoplay-policy=no-user-gesture-required",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  let version;
  let launchError;
  let stderr = "";
  child.on("error", error => { launchError = error; });
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-6000); });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (launchError || child.exitCode !== null || child.signalCode !== null) break;
    try {
      // Let Chrome reserve an available port instead of guessing a shared port.
      // This also avoids accidentally connecting to an unrelated browser.
      const port = Number(readFileSync(portFile, "utf8").split(/\r?\n/)[0]);
      if (Number.isInteger(port) && port > 0 && port <= 65535) {
        const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
          signal: AbortSignal.timeout(1000),
        });
        if (response.ok) version = await response.json();
        if (version?.webSocketDebuggerUrl) break;
      }
    } catch {
      // The port file or DevTools endpoint may not be ready yet.
    }
    await sleep(250);
  }
  if (!version?.webSocketDebuggerUrl) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    throw new Error(`Chrome DevTools endpoint did not start: ${launchError?.message ?? `exit=${child.exitCode}, signal=${child.signalCode}`}\n${stderr}`);
  }

  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  const browser = new CdpPage(ws);
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const page = new CdpPage(ws, sessionId);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  await page.send("Performance.enable");

  return {
    page,
    async close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      child.kill();
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export async function emulate(page, { width, height, mobile, userAgent }) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile: Boolean(mobile),
  });
  if (userAgent) {
    await page.send("Emulation.setUserAgentOverride", { userAgent });
  }
  if (mobile) {
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  }
}

export const UA = {
  pc: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  mobile:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidApp:
    "Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 IKAHIVE-Android/1.2",
};
