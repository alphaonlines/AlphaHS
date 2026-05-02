const assert = require("assert");
const childProcess = require("child_process");
const fs = require("fs/promises");
const path = require("path");

const root = path.resolve(__dirname, "..");
const workspace = path.join(root, ".tmp-wolfbot-test-workspace");
const port = 5199;
const base = `http://127.0.0.1:${port}/ai`;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`${base}/api/status`);
      if (response.status === 401) return;
    } catch {}
    await wait(250);
  }
  throw new Error("Server did not start.");
}

async function main() {
  await fs.rm(workspace, { recursive: true, force: true });
  const child = childProcess.spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: {
      ...process.env,
      WOLFBOT_PORT: String(port),
      WOLFBOT_WORKSPACE_ROOT: workspace,
      WOLFBOT_QUOTA_BYTES: String(1024 * 1024),
      WOLFBOT_TASK_INTERVAL_MS: String(60 * 60 * 1000)
    },
    stdio: "pipe"
  });

  try {
    await waitForServer();

    const unauth = await fetch(`${base}/api/status`);
    assert.strictEqual(unauth.status, 401);

    const wolfSessionWithoutCookie = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ useWolfSession: true })
    });
    assert.strictEqual(wolfSessionWithoutCookie.status, 401);

    const pinLogin = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "anthony", pin: "1111" })
    });
    assert.strictEqual(pinLogin.status, 200);

    const login = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "wolfbot-dev-local" })
    });
    assert.strictEqual(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];

    const status = await fetch(`${base}/api/status`, { headers: { cookie } }).then((r) => r.json());
    assert.strictEqual(status.ok, true);
    assert.strictEqual(path.resolve(status.workspaceRoot), workspace);

    const write = await fetch(`${base}/api/files?path=notes/test.md`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ content: "# Hello\n" })
    });
    assert.strictEqual(write.status, 200);

    const escape = await fetch(`${base}/api/files?path=${encodeURIComponent("../../escape.txt")}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ content: "nope" })
    });
    assert.strictEqual(escape.status, 500);
    const escapeBody = await escape.json();
    assert.match(escapeBody.error, /escapes/);

    const rootDelete = await fetch(`${base}/api/files?path=.`, {
      method: "DELETE",
      headers: { cookie }
    });
    assert.strictEqual(rootDelete.status, 500);

    const deleteFile = await fetch(`${base}/api/files?path=notes/test.md`, {
      method: "DELETE",
      headers: { cookie }
    });
    assert.strictEqual(deleteFile.status, 200);

    const task = await fetch(`${base}/api/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ title: "Smoke queued task", prompt: "Record this task only.", model_mode: "local" })
    });
    assert.strictEqual(task.status, 201);

    const tasks = await fetch(`${base}/api/tasks`, { headers: { cookie } }).then((r) => r.json());
    assert.strictEqual(tasks.inbox.length, 1);

    console.log("Smoke tests passed.");
  } finally {
    child.kill();
    await wait(250);
    await fs.rm(workspace, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
