import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

export const pause = ms => new Promise(done => setTimeout(done, ms));
export const root = resolve(new URL("../..", import.meta.url).pathname);

// Full application source, with ONLY Firebase SDK imports replaced by a local
// deterministic adapter. No production credentials, database, or remote SDK.
export async function startLocalApp(port = 0, host = "127.0.0.1") {
  const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
    ".webmanifest": "application/manifest+json",
    ".mjs": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg",
    ".svg": "image/svg+xml", ".webp": "image/webp" };
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://127.0.0.1").pathname
        .replace(/^\/living-nook-release(?=\/|$)/, "") || "/";
      const file = resolve(root, path === "/" ? "index.html" : `.${decodeURIComponent(path)}`);
      if (!file.startsWith(`${root}${sep}`)) { response.writeHead(403).end(); return; }
      let body = await readFile(file);
      if (path === "/script.js") body = body.toString().replace(
        /https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/firebase-(app|auth|database)\.js/g,
        "./tests/helpers/mobile-layout-firebase.mjs");
      response.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream",
        "cache-control": "no-store", "content-security-policy": "connect-src 'self'; font-src 'self' data:;" });
      response.end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(port, host, done));
  return server;
}

// Serves an immutable historical application snapshot from this repository's
// Git object database while reusing only the local Firebase test adapter.
export async function startHistoricalApp(commit, port = 0, host = "127.0.0.1") {
  const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
    ".webmanifest": "application/manifest+json", ".mjs": "text/javascript",
    ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" };
  const adapterPath = "tests/helpers/mobile-layout-firebase.mjs";
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://127.0.0.1").pathname || "/";
      const relativePath = decodeURIComponent(path === "/" ? "index.html" : path.slice(1));
      if (relativePath.split("/").includes("..")) { response.writeHead(403).end(); return; }
      const body = relativePath === adapterPath
        ? await readFile(resolve(root, adapterPath))
        : execFileSync("git", ["show", `${commit}:${relativePath}`], {
          cwd: root,
          maxBuffer: 8 * 1024 * 1024,
        });
      const content = relativePath.endsWith(".js") || relativePath.endsWith(".mjs")
        ? body.toString().replace(
          /https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/firebase-(app|auth|database)\.js/g,
          "./tests/helpers/mobile-layout-firebase.mjs")
        : body;
      response.writeHead(200, { "content-type": mime[extname(relativePath)] || "application/octet-stream",
        "cache-control": "no-store", "content-security-policy": "connect-src 'self'; font-src 'self' data:;" });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(done => server.listen(port, host, done));
  return server;
}

export async function startBrowser(width = 390, height = 844, {
  externalNetwork = false,
  displayMode = "browser",
  safeAreaInsets = null,
  mobile = true,
  deviceScaleFactor = 1,
} = {}) {
  if (!["browser", "standalone", "standalone-legacy", "standalone-modern"].includes(displayMode)) {
    throw new Error(`Unsupported display mode: ${displayMode}`);
  }
  const profile = await mkdtemp(`${tmpdir()}/living-nook-release-`);
  const child = spawn("/repl/tools/bin/chromium", [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
    ...(externalNetwork ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]),
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const debuggerUrl = await new Promise((done, fail) => {
    let stderr = "";
    const timer = setTimeout(() => fail(new Error(stderr || "Browser timed out")), 15000);
    child.stderr.on("data", chunk => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); done(match[1]); }
    });
    child.once("error", fail);
  });
  const socket = new WebSocket(debuggerUrl);
  await new Promise(done => socket.addEventListener("open", done, { once: true }));
  const pending = new Map(), exceptions = [];
  let sequence = 0;
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails);
    const slot = pending.get(message.id);
    if (!slot) return;
    pending.delete(message.id); clearTimeout(slot.timer);
    message.error ? slot.fail(new Error(message.error.message)) : slot.done(message.result);
  });
  const command = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); fail(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { done, fail, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await command("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => command(method, params, sessionId);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile });
  await send("Emulation.setTouchEmulationEnabled", {
    enabled: mobile,
    ...(mobile ? { maxTouchPoints: 1 } : {}),
  });
  if (displayMode !== "browser") {
    const nativeStandalone = displayMode !== "standalone-modern";
    const mediaStandalone = displayMode !== "standalone-legacy";
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        Object.defineProperty(navigator, "standalone", {
          configurable: true,
          value: ${nativeStandalone}
        });
        const nativeMatchMedia = window.matchMedia.bind(window);
        window.matchMedia = query => {
          const result = nativeMatchMedia(query);
          if (query === "(display-mode: standalone)") {
            Object.defineProperty(result, "matches", {
              configurable: true,
              value: ${mediaStandalone}
            });
          }
          return result;
        };
      })();`,
    });
  }
  if (safeAreaInsets) {
    await send("Emulation.setSafeAreaInsetsOverride", { insets: safeAreaInsets });
  }
  return {
    send, exceptions,
    async evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result?.value;
    },
    async close() {
      socket.close(); child.kill("SIGTERM");
      await new Promise(done => child.exitCode !== null ? done() : child.once("exit", done));
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}
