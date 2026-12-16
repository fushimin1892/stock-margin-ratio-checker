// version.json の latestMarginWeek が、日付の桁数が違う週でも正しく最新を選ぶことを確かめる
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { latestMarginDate } = require("../scripts/build-version");

function withData(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kabu-ver-"));
  try {
    for (const [name, date] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), JSON.stringify({ rows: [{ date }] }));
    }
    fs.writeFileSync(path.join(dir, "index.json"), "[]");
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("1桁の日と2桁の日が混ざっても新しい週を選ぶ", () => {
  withData({ "7203.json": "2026/12/4", "285A.json": "2026/12/11" }, (dir) => {
    assert.strictEqual(latestMarginDate(dir), "2026/12/11");
  });
});

test("月をまたいでも新しい週を選ぶ", () => {
  withData({ "7203.json": "2026/9/25", "6758.json": "2026/10/2" }, (dir) => {
    assert.strictEqual(latestMarginDate(dir), "2026/10/2");
  });
});

test("行が無い銘柄は無視する", () => {
  withData({ "7203.json": "2026/11/27" }, (dir) => {
    fs.writeFileSync(path.join(dir, "6758.json"), JSON.stringify({ rows: [] }));
    assert.strictEqual(latestMarginDate(dir), "2026/11/27");
  });
});
