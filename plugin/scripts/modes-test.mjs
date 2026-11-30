// 通俗解释模式 + 鸡血模式 双开关验收
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REAL = process.env.LOCALAPPDATA;
const TMP = path.join(os.tmpdir(), "mode-test-" + Date.now());
fs.mkdirSync(path.join(TMP, "Witch"), { recursive: true });
process.env.LOCALAPPDATA = TMP;

const results = [];
const ok = (n, p, d = "") => {
  results.push({ n, p });
  console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? "  " + d : ""}`);
};

const mod = await import(pathToFileURL("D:/pojiatishici/witch-armor/index.js").href + "?t=" + Date.now());
const secs = [];
mod.apply({
  effect: (f) => f(),
  systemPrompt: { section: (s) => secs.push(s) },
  tools: { register() {} },
  get: () => undefined,
  logger: { warn() {} },
});

const boost = secs.find((s) => s.name === "witch-armor:boost");
const plain = secs.find((s) => s.name === "witch-armor:plain");
ok("两个开关段都注册", !!boost && !!plain, `boost=${!!boost} plain=${!!plain}`);
ok("order 350 / 360", boost?.order === 350 && plain?.order === 360);

const bf = path.join(TMP, "Witch", "boost.json");
const pf = path.join(TMP, "Witch", "plain.json");

ok("默认都关闭", boost.text() === "" && plain.text() === "");
fs.writeFileSync(pf, JSON.stringify({ enabled: true }));
ok("开启通俗后有内容", plain.text().length > 300, plain.text().length + " chars");
ok("通俗内容是 Plain Language", plain.text().includes("Plain Language"));
ok("开启通俗不影响鸡血", boost.text() === "");
fs.writeFileSync(bf, JSON.stringify({ enabled: true }));
ok("两个同时开", boost.text().length > 300 && plain.text().length > 300);
fs.writeFileSync(pf, JSON.stringify({ enabled: false }));
ok("关闭通俗后清空", plain.text() === "" && boost.text().length > 300);

const ASAR = path.join(REAL, "Programs", "witch-armor-desktop", "resources", "app.asar");
if (fs.existsSync(ASAR)) {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const asar = require("D:/pojiatishici/witch-client/node_modules/@electron/asar");
  const main = asar.extractFile(ASAR, "electron/main.cjs").toString("utf8");
  const pre = asar.extractFile(ASAR, "electron/preload.cjs").toString("utf8");
  const html = asar.extractFile(ASAR, "ui/index.html").toString("utf8");
  const app = asar.extractFile(ASAR, "ui/app.js").toString("utf8");
  ok("主进程 plain handler", main.includes("hs:plainSet") && main.includes("hs:plainGet"));
  ok("preload 暴露 plain", pre.includes("plainGet:"));
  ok("UI 有通俗按钮", html.includes('id="plainToggle"'));
  ok("UI 有通俗指示灯", html.includes('id="pillPlain"'));
  ok("app.js 绑定 togglePlain", app.includes("togglePlain"));
  const handlers = [...main.matchAll(/ipcMain\.handle\("([^"]+)"/g)].map((x) => x[1]);
  const exposed = [...pre.matchAll(/invoke\("([^"]+)"/g)].map((x) => x[1]);
  const missing = exposed.filter((h) => !handlers.includes(h));
  ok("preload→main IPC 全齐", missing.length === 0, missing.join(",") || exposed.length + " 个");
} else ok("安装版存在", false, ASAR);

fs.rmSync(TMP, { recursive: true, force: true });
const pass = results.filter((r) => r.p).length;
console.log(`\n[模式开关] ${pass}/${results.length}`);
process.exit(results.length - pass);
