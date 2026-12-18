// 本番 API の確認（GitHub Actions の api-check.yml から動かす。手元でも node scripts/api-check.js で動く）。
// クラウドの月次点検は API に直接つなげないので、この結果（Actions の概要とログ）を読んで確かめる。
// 追加パッケージなし。取得元へは問い合わせず、本番 API だけを読む。
"use strict";
const fs = require("fs");
const path = require("path");

const BASE = (process.env.KABU_API_BASE || "https://kabu.129-221-221-244.sslip.io").replace(/\/$/, "");
const WAIT_MS = Number(process.env.VERSION_WAIT_MS ?? 15 * 60 * 1000);
const local = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "version.json"), "utf8"));
const lines = [];
let failed = 0;
const log = (ok, name, detail) => {
  if (!ok) failed++;
  lines.push(`| ${ok ? "OK" : "NG"} | ${name} | ${String(detail).replace(/\|/g, "\\|").replace(/\n/g, " ")} |`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(p) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(BASE + p, { signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { status: res.status, json, text };
    } catch (e) {
      if (i === 3) return { status: 0, json: null, text: String(e.message || e) };
      await sleep(5000 * i);
    }
  }
}

(async () => {
  // 1. main の最新を取り込めているか（push 直後は最大 15 分待つ）
  const until = Date.now() + WAIT_MS;
  let v;
  for (;;) {
    v = await get("/version.json");
    if (v.json?.code?.commit === local.code?.commit || Date.now() > until) break;
    await sleep(60000);
  }
  log(v.json?.code?.commit === local.code?.commit, "取り込んだ版 /version.json",
    `API ${v.json?.code?.commit || v.status} / main ${local.code?.commit}`);

  // 2. 信用残と株価（値は Actions の概要に残す。取得元との突き合わせは月次点検が行う）
  for (const code of ["7203", "285A"]) {
    const m = await get(`/api/margin?code=${code}`);
    const row = m.json?.rows?.[0];
    log(m.status === 200 && row && row.buy >= 0 && row.sell >= 0,
      `信用残 ${code}`, row ? `${row.date} 買い残 ${row.buy} 売り残 ${row.sell} 倍率 ${row.ratio} 終値 ${row.close} (${m.json.source})` : `HTTP ${m.status}`);
    const q = await get(`/api/quote?code=${code}`);
    log(q.status === 200 && Number.isFinite(q.json?.price),
      `株価 ${code}`, q.json ? `${q.json.price} 円 / 時刻 ${q.json.time} / live ${q.json.live}` : `HTTP ${q.status}`);
  }
  const s = await get("/api/search?q=" + encodeURIComponent("トヨタ"));
  log(s.status === 200 && s.json?.results?.some((r) => r.code === "7203"), "銘柄検索 トヨタ", `HTTP ${s.status} / ${s.json?.results?.length ?? 0} 件`);

  // 3. 本番で出てはいけないもの
  const auth = await get("/api/auth?action=me");
  log(auth.status === 503, "アカウント機能は無効 (503)", `HTTP ${auth.status}`);
  for (const p of ["/api/auth.js", "/api/margin.js", "/api/%2e%2e/server.js", "/.env", "/server.js", "/lib/auth.js", "/.git/config"]) {
    const r = await get(p);
    log(r.status === 404 && !/require\(|module\.exports|SMTP_|\[core\]/.test(r.text), `読めないこと ${p}`, `HTTP ${r.status}`);
  }

  const table = [`API: ${BASE}  確認時刻: ${new Date().toISOString()}`, "", "| 結果 | 項目 | 内容 |", "|---|---|---|", ...lines].join("\n");
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
  if (failed) {
    console.error(`NG が ${failed} 件あります`);
    process.exit(1);
  }
})();
