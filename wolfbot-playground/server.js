const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = Number(process.env.WOLFBOT_PORT || 5062);
const PRIMARY_BASE = process.env.WOLFBOT_BASE_PATH || "/AI";
const BASES = Array.from(new Set([PRIMARY_BASE, "/AI", "/ai"]));
const WORKSPACE_ROOT = path.resolve(process.env.WOLFBOT_WORKSPACE_ROOT || "C:\\WolfBot\\workspaces\\anthony");
const QUOTA_BYTES = Number(process.env.WOLFBOT_QUOTA_BYTES || 25 * 1024 * 1024 * 1024);
const TASK_INTERVAL_MS = Number(process.env.WOLFBOT_TASK_INTERVAL_MS || 5 * 60 * 1000);
const ACCESS_TOKEN = process.env.WOLFBOT_ACCESS_TOKEN || "";
const DEV_TOKEN = "wolfbot-dev-local";
const LOGIN_USER = (process.env.WOLFBOT_LOGIN_USER || "anthony").trim().toLowerCase();
const LOGIN_PIN = process.env.WOLFBOT_LOGIN_PIN || "";
const LOCAL_DEV_PIN = "1111";
const SESSION_SECRET = process.env.WOLFBOT_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const OLLAMA_URL = (process.env.WOLFBOT_OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const LOCAL_TEXT_MODEL = process.env.WOLFBOT_LOCAL_TEXT_MODEL || "gemma4:e2b-it-q4_K_M";
const LOCAL_VISION_MODEL = process.env.WOLFBOT_LOCAL_VISION_MODEL || "gemma4:e4b-it-q4_K_M";
const OPENAI_MODEL = process.env.WOLFBOT_OPENAI_MODEL || "gpt-4.1-mini";
const WOLF_FD_API_URL = (process.env.WOLF_FD_API_URL || "http://127.0.0.1:5057").replace(/\/+$/, "");
const WOLF_FD_LEDGER_TOKEN = process.env.WOLF_FD_LEDGER_TOKEN || "";
const WOLF_FD_LEDGER_USER = (process.env.WOLF_FD_LEDGER_USER || LOGIN_USER).trim().toLowerCase();

const dirs = {
  memory: "memory",
  summaries: "memory/summaries",
  logs: "logs",
  tasks: "tasks",
  uploads: "uploads",
  outputs: "outputs",
  taskOutputs: "outputs/tasks"
};

function now() {
  return new Date().toISOString();
}

function json(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(body);
}

function text(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}

function sign(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}

function normalizeSessionUser(user = {}) {
  const email = String(user.email || "").trim().toLowerCase();
  const name = String(user.name || user.displayName || user.username || email || LOGIN_USER).trim();
  const sub = String(user.sub || user.id || user.userId || email || name || LOGIN_USER).trim();
  const roles = Array.isArray(user.roles) ? user.roles.map((role) => String(role)) : [];
  const wolfUserId = user.wolfUserId ?? user.id ?? null;
  return {
    sub: sub || LOGIN_USER,
    wolfUserId,
    name: name || LOGIN_USER,
    email,
    roles,
    authSource: user.authSource || "wolfbot",
    iat: Number(user.iat || Date.now())
  };
}

function makeSession(user = {}) {
  const payload = Buffer.from(JSON.stringify(normalizeSessionUser(user))).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function makeSessionCookie(base, user = {}) {
  return `wolfbot_session=${encodeURIComponent(makeSession(user))}; HttpOnly; SameSite=Lax; Path=${base}; Max-Age=604800`;
}

function parseCookies(req) {
  const cookies = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey) cookies[rawKey] = decodeURIComponent(rest.join("="));
  }
  return cookies;
}

function readSession(req) {
  const token = parseCookies(req).wolfbot_session;
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = sign(payload);
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return normalizeSessionUser(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  } catch {
    return null;
  }
}

async function fetchWolfAuthUser(req) {
  const cookie = String(req.headers.cookie || "");
  if (!cookie.includes("fd_session=")) return null;
  const response = await fetch(`${WOLF_FD_API_URL}/api/auth/me`, {
    headers: { cookie }
  });
  if (!response.ok) return null;
  const data = await response.json().catch(() => ({}));
  if (!data.ok || !data.user) return null;
  return normalizeSessionUser({
    ...data.user,
    sub: data.user.id,
    wolfUserId: data.user.id,
    authSource: "wolf"
  });
}

async function fetchWolfCredentialUser(body = {}) {
  const email = String(body.email || body.username || "").trim().toLowerCase();
  const password = String(body.password ?? body.pin ?? "");
  if (!email || !password) return { ok: false, status: 400, error: "Email and password are required." };
  try {
    const response = await fetch(`${WOLF_FD_API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || !data.user) {
      return { ok: false, status: response.status || 403, error: data.error || "WOLF FD login was not approved." };
    }
    return {
      ok: true,
      user: normalizeSessionUser({
        ...data.user,
        sub: data.user.id,
        wolfUserId: data.user.id,
        authSource: "wolf"
      })
    };
  } catch (error) {
    await logEvent("wolf_credential_login_failed", { error: error.message }).catch(() => {});
    return { ok: false, status: 503, error: "WOLF FD login is unavailable right now." };
  }
}

async function currentAuthUser(req) {
  const session = readSession(req);
  if (session) return session;
  try {
    return await fetchWolfAuthUser(req);
  } catch (error) {
    await logEvent("wolf_auth_check_failed", { error: error.message }).catch(() => {});
    return null;
  }
}

async function requireAuth(req, res) {
  const user = await currentAuthUser(req);
  if (user) return user;
  json(res, 401, { ok: false, error: "Login required." });
  return null;
}

function hostWithoutPort(req) {
  const raw = String(req.headers.host || "").toLowerCase();
  if (raw.startsWith("[")) return raw.slice(1, raw.indexOf("]"));
  return raw.split(":")[0];
}

function isLocalRequest(req) {
  const host = hostWithoutPort(req);
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function validLogin(body, req) {
  const submittedUser = String(body.username || LOGIN_USER).trim().toLowerCase();
  const submittedSecret = String(body.pin ?? body.password ?? body.token ?? "");
  const tokenValid = Boolean(ACCESS_TOKEN && body.token === ACCESS_TOKEN);
  const devTokenValid = Boolean(!ACCESS_TOKEN && isLocalRequest(req) && body.token === DEV_TOKEN);
  const expectedPin = LOGIN_PIN || (isLocalRequest(req) ? LOCAL_DEV_PIN : "");
  const pinValid = Boolean(expectedPin && submittedUser === LOGIN_USER && submittedSecret === expectedPin);
  return tokenValid || devTokenValid || pinValid;
}

function legacyLoginUser(body = {}) {
  const submittedUser = String(body.username || LOGIN_USER).trim().toLowerCase();
  return normalizeSessionUser({
    sub: submittedUser || LOGIN_USER,
    name: submittedUser || LOGIN_USER,
    authSource: "wolfbot"
  });
}

function ledgerUserKey(user = {}) {
  return String(user.email || user.name || user.sub || WOLF_FD_LEDGER_USER).trim().toLowerCase() || WOLF_FD_LEDGER_USER;
}

async function readBody(req, maxBytes = 25 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Request body too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, maxBytes) {
  const body = await readBody(req, maxBytes);
  if (!body.length) return {};
  return JSON.parse(body.toString("utf8"));
}

function safeRel(input = ".") {
  const raw = String(input || ".").replaceAll("\\", "/").replace(/^\/+/, "");
  if (raw.includes("\0")) throw new Error("Invalid path.");
  return raw || ".";
}

function resolveWorkspace(input = ".") {
  const target = path.resolve(WORKSPACE_ROOT, safeRel(input));
  const rootWithSep = WORKSPACE_ROOT.endsWith(path.sep) ? WORKSPACE_ROOT : WORKSPACE_ROOT + path.sep;
  if (target !== WORKSPACE_ROOT && !target.startsWith(rootWithSep)) {
    throw new Error("Path escapes the WolfBot workspace.");
  }
  return target;
}

async function workspaceSize(dir = WORKSPACE_ROOT) {
  let total = 0;
  async function walk(current) {
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) total += (await fsp.stat(full)).size;
    }
  }
  await walk(dir);
  return total;
}

async function ensureQuota(additionalBytes = 0, replacingPath = null) {
  let replacingSize = 0;
  if (replacingPath && fs.existsSync(replacingPath)) replacingSize = (await fsp.stat(replacingPath)).size;
  const used = await workspaceSize();
  if (used - replacingSize + additionalBytes > QUOTA_BYTES) {
    throw new Error("Workspace quota would exceed 25 GB.");
  }
}

async function appendLine(rel, obj) {
  const file = resolveWorkspace(rel);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.appendFile(file, JSON.stringify(obj) + "\n", "utf8");
}

async function readJsonl(rel) {
  const file = resolveWorkspace(rel);
  if (!fs.existsSync(file)) return [];
  const raw = await fsp.readFile(file, "utf8");
  return raw.split(/\r?\n/).filter(Boolean).map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return { malformed: true, line };
    }
  });
}

async function writeJsonl(rel, rows) {
  const file = resolveWorkspace(rel);
  const body = rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : "");
  await ensureQuota(Buffer.byteLength(body), file);
  await fsp.writeFile(file, body, "utf8");
}

async function initWorkspace() {
  await fsp.mkdir(WORKSPACE_ROOT, { recursive: true });
  for (const rel of Object.values(dirs)) await fsp.mkdir(resolveWorkspace(rel), { recursive: true });
  const files = {
    "tasks/inbox.jsonl": "",
    "tasks/active.jsonl": "",
    "tasks/done.jsonl": "",
    "tasks/errors.jsonl": "",
    "logs/wolfbot.log": "",
    "memory/projects.md": "# WolfBot Projects\n\n- `msilaptop` hosts the private WolfBot workspace prototype.\n- `alphahs` hosts the Wolf server ecosystem.\n",
    "memory/core.md": "# WolfBot Core Memory\n\nWolfBot is Anthony's private AI workspace assistant for chat, tasks, memory, uploads, and controlled file work.\n\n## Rules\n\n- Work only inside this workspace root.\n- Do not store secrets in memory files.\n- Prefer local Ollama for private/default work and API models for harder tasks when configured.\n"
  };
  for (const [rel, content] of Object.entries(files)) {
    const file = resolveWorkspace(rel);
    if (!fs.existsSync(file)) await fsp.writeFile(file, content, "utf8");
  }
}

async function logEvent(type, data = {}) {
  await appendLine("logs/wolfbot.log", { ts: now(), type, ...data });
}

async function compactMemoryIfNeeded() {
  const logFile = resolveWorkspace("logs/wolfbot.log");
  if (!fs.existsSync(logFile)) return { compacted: false };
  const stat = await fsp.stat(logFile);
  if (stat.size < Number(process.env.WOLFBOT_COMPACT_AFTER_BYTES || 512 * 1024)) {
    return { compacted: false, reason: "below_threshold" };
  }
  const raw = await fsp.readFile(logFile, "utf8");
  const lines = raw.split(/\r?\n/).filter(Boolean);
  const counts = {};
  for (const line of lines) {
    try {
      const item = JSON.parse(line);
      counts[item.type || "unknown"] = (counts[item.type || "unknown"] || 0) + 1;
    } catch {
      counts.malformed = (counts.malformed || 0) + 1;
    }
  }
  const summary = `# Log Summary ${now()}\n\n- Lines: ${lines.length}\n- Bytes: ${stat.size}\n- Event counts: ${JSON.stringify(counts)}\n\nRaw logs were retained.\n`;
  const name = `memory/summaries/log-${Date.now()}.md`;
  await ensureQuota(Buffer.byteLength(summary), resolveWorkspace(name));
  await fsp.writeFile(resolveWorkspace(name), summary, "utf8");
  return { compacted: true, file: name };
}

async function callOllama({ prompt, model = LOCAL_TEXT_MODEL, imageRel = null }) {
  const messages = [{ role: "user", content: prompt }];
  if (imageRel) {
    const imagePath = resolveWorkspace(imageRel);
    messages[0].images = [await fsp.readFile(imagePath, "base64")];
    model = LOCAL_VISION_MODEL;
  }
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false })
  });
  if (!response.ok) throw new Error(`Ollama failed: ${response.status} ${await response.text()}`);
  const data = await response.json();
  return {
    provider: "ollama",
    modelKey: model,
    text: data.message?.content || "",
    inputTokens: Number(data.prompt_eval_count || 0),
    outputTokens: Number(data.eval_count || 0)
  };
}

async function callOpenAI({ prompt }) {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not configured.");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({ model: OPENAI_MODEL, input: prompt })
  });
  if (!response.ok) throw new Error(`OpenAI failed: ${response.status} ${await response.text()}`);
  const data = await response.json();
  const text = data.output_text || (data.output || []).flatMap((item) => item.content || []).map((part) => part.text || "").join("\n");
  return {
    provider: "openai",
    modelKey: OPENAI_MODEL,
    text,
    inputTokens: Number(data.usage?.input_tokens || data.usage?.prompt_tokens || 0),
    outputTokens: Number(data.usage?.output_tokens || data.usage?.completion_tokens || 0)
  };
}

async function runModel({ prompt, mode = "hybrid", imageRel = null }) {
  if (mode === "api") return await callOpenAI({ prompt });
  try {
    return await callOllama({ prompt, imageRel });
  } catch (error) {
    if (mode === "hybrid") return await callOpenAI({ prompt });
    throw error;
  }
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || "").length / 4));
}

async function fetchWolfTokenStatus(externalUserKey = WOLF_FD_LEDGER_USER) {
  if (!WOLF_FD_LEDGER_TOKEN) {
    return { ok: false, skipped: "missing_token", usage: [] };
  }
  const response = await fetch(`${WOLF_FD_API_URL}/api/botbot/external/usage-status`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-botbot-ledger-token": WOLF_FD_LEDGER_TOKEN
    },
    body: JSON.stringify({ externalUserKey })
  });
  const body = await response.text();
  let data = {};
  try {
    data = body ? JSON.parse(body) : {};
  } catch {
    data = { raw: body };
  }
  if (!response.ok || data.ok === false) {
    throw new Error(`Token ledger status failed: ${response.status} ${data.error || body}`);
  }
  return data;
}

function summarizeTokenUsage(usage = []) {
  const rows = Array.isArray(usage) ? usage : [];
  const local = rows.find((row) => row.billingModelKey === "local" || row.modelKey === "local");
  const primary = local || rows[0] || null;
  if (!primary) return { available: false, usage: rows };
  return {
    available: true,
    usage: rows,
    primary: {
      modelKey: primary.modelKey,
      billingModelKey: primary.billingModelKey || primary.modelKey,
      displayName: primary.displayName || primary.modelKey,
      tokensUsed: Number(primary.tokensUsed || 0),
      quota: Number(primary.quota || 0),
      quotaRemaining: Number(primary.quotaRemaining || 0),
      pctUsed: Number(primary.pctUsed || 0)
    }
  };
}

async function recordWolfTokenUsage({ result, source, taskKey, responseMs = 0, status = "success", errorCode = "", externalUserKey = WOLF_FD_LEDGER_USER }) {
  if (!WOLF_FD_LEDGER_TOKEN) {
    await logEvent("token_sync_skipped", { reason: "missing_token", source, provider: result?.provider || "unknown" });
    return { ok: false, skipped: "missing_token", usage: [] };
  }

  const inputTokens = Number(result?.inputTokens || 0) || estimateTokens(result?.prompt || "");
  const outputTokens = Number(result?.outputTokens || 0) || estimateTokens(result?.text || "");

  const response = await fetch(`${WOLF_FD_API_URL}/api/botbot/external/usage`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-botbot-ledger-token": WOLF_FD_LEDGER_TOKEN
    },
    body: JSON.stringify({
      externalUserKey,
      modelKey: result?.modelKey || (result?.provider === "openai" ? OPENAI_MODEL : LOCAL_TEXT_MODEL),
      provider: result?.provider || "wolfbot",
      inputTokens,
      outputTokens,
      source,
      taskKey,
      responseMs,
      status,
      errorCode
    })
  });

  const body = await response.text();
  let data = {};
  try {
    data = body ? JSON.parse(body) : {};
  } catch {
    data = { raw: body };
  }
  if (!response.ok || data.ok === false) {
    throw new Error(`Token ledger sync failed: ${response.status} ${data.error || body}`);
  }
  return data;
}

async function processTask(task) {
  const prompt = [
    "You are WolfBot's private background worker.",
    "Do not claim to have edited files unless the app explicitly did it.",
    "Summarize the task, give a useful result, and list safe next actions.",
    "",
    `Task title: ${task.title}`,
    `Task prompt: ${task.prompt}`
  ].join("\n");
  const result = await runModel({ prompt, mode: task.model_mode || "hybrid" });
  await recordWolfTokenUsage({
    result: { ...result, prompt },
    source: "wolfbot-task",
    taskKey: task.id,
    externalUserKey: task.created_by_email || task.created_by_key || task.created_by || WOLF_FD_LEDGER_USER
  }).catch((error) =>
    logEvent("token_sync_error", { source: "wolfbot-task", taskId: task.id, error: error.message })
  );
  const outputRel = `outputs/tasks/${task.id}.md`;
  const body = `# ${task.title}\n\n- Task ID: ${task.id}\n- Completed: ${now()}\n- Provider: ${result.provider}\n\n${result.text}\n`;
  await ensureQuota(Buffer.byteLength(body), resolveWorkspace(outputRel));
  await fsp.writeFile(resolveWorkspace(outputRel), body, "utf8");
  return { ...task, status: "done", completed_at: now(), result: outputRel, provider: result.provider };
}

let workerRunning = false;
async function removeActiveTask(id) {
  const active = await readJsonl("tasks/active.jsonl");
  await writeJsonl("tasks/active.jsonl", active.filter((task) => task.id !== id));
}

async function runWorkerOnce() {
  if (workerRunning) return { ok: true, skipped: "already_running" };
  workerRunning = true;
  const started = now();
  const report = { ok: true, started, processed: 0, errors: 0 };
  try {
    await logEvent("worker_start", { started });
    const inbox = await readJsonl("tasks/inbox.jsonl");
    const valid = inbox.filter((row) => row && !row.malformed);
    await writeJsonl("tasks/inbox.jsonl", []);
    for (const task of valid) {
      const active = { ...task, status: "active", claimed_at: now() };
      await appendLine("tasks/active.jsonl", active);
      try {
        const done = await processTask(active);
        await appendLine("tasks/done.jsonl", done);
        report.processed += 1;
      } catch (error) {
        await appendLine("tasks/errors.jsonl", { ...active, status: "error", error: error.message, failed_at: now() });
        report.errors += 1;
      } finally {
        await removeActiveTask(active.id);
      }
    }
    report.compaction = await compactMemoryIfNeeded();
    await logEvent("worker_done", report);
    return report;
  } finally {
    workerRunning = false;
  }
}

function matchBase(pathname) {
  return BASES.find((base) => pathname === base || pathname.startsWith(`${base}/`));
}

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function serveStatic(req, res, pathname, base) {
  const rel = pathname === base || pathname === `${base}/` ? "public/index.html" : "public/" + pathname.slice(base.length + 1);
  const file = path.resolve(__dirname, rel);
  if (!file.startsWith(path.resolve(__dirname, "public") + path.sep) && file !== path.resolve(__dirname, "public/index.html")) {
    return text(res, 404, "Not found");
  }
  if (!fs.existsSync(file) || (await fsp.stat(file)).isDirectory()) return text(res, 404, "Not found");
  text(res, 200, await fsp.readFile(file), contentType(file));
}

async function handleApi(req, res, pathname, base) {
  if (pathname === `${base}/api/login` && req.method === "POST") {
    const body = await readJson(req, 64 * 1024);
    if (body.useWolfSession) {
      const wolfUser = await fetchWolfAuthUser(req);
      if (!wolfUser) {
        return json(res, 401, { ok: false, error: "Sign in through the WOLF FD Dashboard first, then try again." });
      }
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": makeSessionCookie(base, wolfUser)
      });
      return res.end(JSON.stringify({ ok: true, user: wolfUser }));
    }
    const submittedUser = String(body.username || body.email || "").trim().toLowerCase();
    const shouldTryWolfCredentials = Boolean((body.useWolfCredentials || submittedUser.includes("@")) && submittedUser && (body.password || body.pin));
    let wolfCredentialError = "";
    if (shouldTryWolfCredentials) {
      const wolfLogin = await fetchWolfCredentialUser(body);
      if (wolfLogin.ok) {
        res.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "set-cookie": makeSessionCookie(base, wolfLogin.user)
        });
        return res.end(JSON.stringify({ ok: true, user: wolfLogin.user }));
      }
      wolfCredentialError = wolfLogin.error || "WOLF FD login was not approved.";
    }
    if (!validLogin(body, req)) {
      return json(res, 403, { ok: false, error: wolfCredentialError || "Invalid username, password, PIN, or access token." });
    }
    const loginUser = legacyLoginUser(body);
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "set-cookie": makeSessionCookie(base, loginUser)
    });
    return res.end(JSON.stringify({ ok: true, user: loginUser }));
  }
  const authUser = await requireAuth(req, res);
  if (!authUser) return;

  if (pathname === `${base}/api/status`) {
    const used = await workspaceSize();
    let tokenLedger = { available: false, usage: [] };
    try {
      const tokenStatus = await fetchWolfTokenStatus(ledgerUserKey(authUser));
      tokenLedger = summarizeTokenUsage(tokenStatus.usage || []);
    } catch (error) {
      tokenLedger = { available: false, error: error.message, usage: [] };
      await logEvent("token_status_error", { user: ledgerUserKey(authUser), error: error.message }).catch(() => {});
    }
    return json(res, 200, {
      ok: true,
      workspaceRoot: WORKSPACE_ROOT,
      quotaBytes: QUOTA_BYTES,
      usedBytes: used,
      freeBytes: Math.max(0, QUOTA_BYTES - used),
      models: { ollamaUrl: OLLAMA_URL, localText: LOCAL_TEXT_MODEL, localVision: LOCAL_VISION_MODEL, openai: OPENAI_MODEL },
      tokenLedger,
      worker: { intervalMs: TASK_INTERVAL_MS, running: workerRunning },
      auth: {
        user: {
          sub: authUser.sub,
          wolfUserId: authUser.wolfUserId,
          name: authUser.name,
          email: authUser.email,
          roles: authUser.roles,
          authSource: authUser.authSource
        },
        loginUser: LOGIN_USER,
        pinLoginEnabled: Boolean(LOGIN_PIN || isLocalRequest(req)),
        tokenLoginEnabled: Boolean(ACCESS_TOKEN),
        devTokenEnabled: !ACCESS_TOKEN && isLocalRequest(req)
      }
    });
  }

  if (pathname === `${base}/api/tasks`) {
    if (req.method === "GET") {
      return json(res, 200, {
        ok: true,
        inbox: await readJsonl("tasks/inbox.jsonl"),
        active: await readJsonl("tasks/active.jsonl"),
        done: await readJsonl("tasks/done.jsonl"),
        errors: await readJsonl("tasks/errors.jsonl")
      });
    }
    if (req.method === "POST") {
      const body = await readJson(req, 256 * 1024);
      const task = {
        id: crypto.randomUUID(),
        created_at: now(),
        created_by: authUser.name || authUser.email || LOGIN_USER,
        created_by_email: authUser.email || "",
        created_by_key: ledgerUserKey(authUser),
        status: "queued",
        title: String(body.title || "Untitled task").slice(0, 160),
        prompt: String(body.prompt || "").slice(0, 12000),
        allowed_paths: Array.isArray(body.allowed_paths) ? body.allowed_paths.map(safeRel) : ["."],
        model_mode: ["local", "api", "hybrid"].includes(body.model_mode) ? body.model_mode : "hybrid",
        priority: Number(body.priority || 5)
      };
      await appendLine("tasks/inbox.jsonl", task);
      await logEvent("task_created", { id: task.id, title: task.title, createdBy: task.created_by_key });
      return json(res, 201, { ok: true, task });
    }
  }

  if (pathname === `${base}/api/worker/run` && req.method === "POST") {
    return json(res, 200, await runWorkerOnce());
  }

  if (pathname === `${base}/api/chat` && req.method === "POST") {
    const body = await readJson(req, 1024 * 1024);
    const memory = await fsp.readFile(resolveWorkspace("memory/core.md"), "utf8").catch(() => "");
    const prompt = `${memory}\n\nUser says:\n${String(body.message || "").slice(0, 16000)}`;
    const startedAt = Date.now();
    const result = await runModel({ prompt, mode: body.model_mode || "hybrid", imageRel: body.imageRel || null });
    const ledgerResult = await recordWolfTokenUsage({
      result: { ...result, prompt },
      source: "wolfbot-chat",
      taskKey: body.imageRel ? "chat-with-image" : "chat",
      responseMs: Date.now() - startedAt,
      externalUserKey: ledgerUserKey(authUser)
    }).catch((error) => {
      logEvent("token_sync_error", { source: "wolfbot-chat", error: error.message });
      return { ok: false, error: error.message, usage: [] };
    });
    const tokenLedger = summarizeTokenUsage(ledgerResult.usage || []);
    await logEvent("chat", { provider: result.provider, modelKey: result.modelKey, inputTokens: result.inputTokens, outputTokens: result.outputTokens, hasImage: Boolean(body.imageRel), user: ledgerUserKey(authUser), tokenLedgerOk: ledgerResult.ok === true });
    return json(res, 200, { ok: true, ...result, tokenLedger });
  }

  if (pathname === `${base}/api/upload` && req.method === "POST") {
    const body = await readJson(req, 35 * 1024 * 1024);
    const filename = path.basename(String(body.filename || "upload.bin")).replace(/[^\w.\- ]+/g, "_");
    const bytes = Buffer.from(String(body.data || ""), "base64");
    if (!bytes.length) throw new Error("Upload data is empty.");
    const rel = `uploads/${Date.now()}-${filename}`;
    const file = resolveWorkspace(rel);
    await ensureQuota(bytes.length, file);
    await fsp.writeFile(file, bytes);
    await appendLine("logs/uploads.jsonl", { ts: now(), rel, filename, mime: body.mime || "application/octet-stream", bytes: bytes.length });
    return json(res, 201, { ok: true, file: { rel, filename, mime: body.mime, bytes: bytes.length } });
  }

  if (pathname === `${base}/api/files`) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const rel = url.searchParams.get("path") || ".";
    const full = resolveWorkspace(rel);
    if (req.method === "GET") {
      const stat = await fsp.stat(full);
      if (stat.isDirectory()) {
        const entries = await fsp.readdir(full, { withFileTypes: true });
        const rows = await Promise.all(entries.map(async (entry) => {
          const child = path.join(full, entry.name);
          const childStat = await fsp.stat(child);
          return {
            name: entry.name,
            rel: path.relative(WORKSPACE_ROOT, child).replaceAll("\\", "/") || ".",
            type: entry.isDirectory() ? "dir" : "file",
            size: childStat.size,
            modified: childStat.mtime.toISOString()
          };
        }));
        return json(res, 200, { ok: true, path: safeRel(rel), entries: rows });
      }
      const content = stat.size <= 1024 * 1024 ? await fsp.readFile(full, "utf8") : "";
      return json(res, 200, { ok: true, path: safeRel(rel), size: stat.size, content, truncated: stat.size > 1024 * 1024 });
    }
    if (req.method === "POST") {
      const body = await readJson(req, 2 * 1024 * 1024);
      const content = String(body.content || "");
      await fsp.mkdir(path.dirname(full), { recursive: true });
      await ensureQuota(Buffer.byteLength(content), full);
      await fsp.writeFile(full, content, "utf8");
      await logEvent("file_write", { rel: safeRel(rel), bytes: Buffer.byteLength(content) });
      return json(res, 200, { ok: true, path: safeRel(rel) });
    }
    if (req.method === "DELETE") {
      if (full === WORKSPACE_ROOT) throw new Error("Refusing to delete the workspace root.");
      if (!fs.existsSync(full)) return json(res, 404, { ok: false, error: "Path does not exist." });
      const stat = await fsp.stat(full);
      await fsp.rm(full, { recursive: stat.isDirectory(), force: true });
      await logEvent("file_delete", { rel: safeRel(rel), type: stat.isDirectory() ? "dir" : "file" });
      return json(res, 200, { ok: true, path: safeRel(rel), deleted: true });
    }
  }

  if (pathname === `${base}/api/memory` && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      core: await fsp.readFile(resolveWorkspace("memory/core.md"), "utf8"),
      projects: await fsp.readFile(resolveWorkspace("memory/projects.md"), "utf8")
    });
  }

  json(res, 404, { ok: false, error: "Unknown API route." });
}

async function handler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const base = matchBase(url.pathname);
    if (!base) return text(res, 404, `WolfBot lives at ${PRIMARY_BASE}`);
    if (url.pathname.startsWith(`${base}/api/`)) return await handleApi(req, res, url.pathname, base);
    return await serveStatic(req, res, url.pathname, base);
  } catch (error) {
    json(res, 500, { ok: false, error: error.message });
  }
}

async function main() {
  await initWorkspace();
  if (process.argv.includes("--worker-once")) {
    console.log(JSON.stringify(await runWorkerOnce(), null, 2));
    return;
  }
  const server = http.createServer(handler);
  server.listen(PORT, () => {
    console.log(`WolfBot private AI workspace: http://127.0.0.1:${PORT}${PRIMARY_BASE}`);
    console.log(`Workspace root: ${WORKSPACE_ROOT}`);
    if (!ACCESS_TOKEN) console.log(`Development login token: ${DEV_TOKEN}`);
  });
  setInterval(() => runWorkerOnce().catch((error) => logEvent("worker_crash", { error: error.message })), TASK_INTERVAL_MS).unref();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
