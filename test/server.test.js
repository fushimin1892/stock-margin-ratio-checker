// ローカルサーバーが . で始まるファイル (.env.local など秘密情報) を配信しないことを確かめる
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 3600 + Math.floor(Math.random() * 80);
const SECRET_FILE = path.join(ROOT, ".env.kabu-test"); // .gitignore の .env.* で除外される

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/`);
      return;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("server did not start");
}

test("ドットファイルは 403 で断り、通常のファイルは配信する", async (t) => {
  fs.writeFileSync(SECRET_FILE, "SECRET=should-not-leak\n");
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  t.after(() => {
    child.kill();
    fs.rmSync(SECRET_FILE, { force: true });
  });
  await waitForServer();

  for (const p of [
    "/.env.kabu-test",
    "/%2eenv.kabu-test",
    "/.env",
    "/.git/config",
    "/.github/workflows/update-data.yml",
    "/.data/auth.json",
    "/data/../.env.kabu-test",
  ]) {
    const res = await fetch(`http://127.0.0.1:${PORT}${p}`);
    const body = await res.text();
    assert.notStrictEqual(res.status, 200, `${p} が配信された`);
    assert.ok(!body.includes("should-not-leak"), `${p} の中身が漏れた`);
  }

  const ok = await fetch(`http://127.0.0.1:${PORT}/version.json`);
  assert.strictEqual(ok.status, 200);
});

test("公開用の設定ではアカウント機能を出さず、壊れた URL でも止まらない", async (t) => {
  const port = PORT + 100;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), KABU_PRODUCTION: "1", KV_REST_API_URL: "", UPSTASH_REDIS_REST_URL: "" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { await fetch(base + "/api/margin?code=x"); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
  }
  const me = await fetch(base + "/api/auth?action=me");
  assert.strictEqual(me.status, 503);
  assert.strictEqual((await me.json()).unavailable, true);

  await new Promise((resolve, reject) => {
    require("http").get({ host: "127.0.0.1", port, path: "//" }, (res) => { res.resume(); res.on("end", resolve); }).on("error", reject);
  });
  assert.strictEqual((await fetch(base + "/api/margin?code=x")).status, 400);

  // 入口 (Caddy) は /api/* をそのまま渡すので、プログラムの中身を配信してはいけない
  for (const p of ["/api/auth.js", "/api/margin.js", "/api/%2e%2e/lib/auth.js", "/lib/auth.js", "/server.js", "/version.json"]) {
    const body = await new Promise((resolve, reject) => {
      require("http").get({ host: "127.0.0.1", port, path: p }, (res) => {
        let b = "";
        res.on("data", (c) => (b += c));
        res.on("end", () => resolve({ status: res.statusCode, b }));
      }).on("error", reject);
    });
    assert.strictEqual(body.status, 404, `${p} が配信された`);
    assert.ok(!body.b.includes("require("), `${p} の中身が漏れた`);
  }
});
