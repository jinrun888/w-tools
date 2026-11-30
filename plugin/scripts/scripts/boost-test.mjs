// 鸡血模式验收（插件侧 + 安装版 IPC/DOM）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const asar = require("D:/pojiatishici/witch-client/node_modules/@electron/asar");

const results = [];
const ok = (n, p, d = "") => {
  results.push({ n, p });
  console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? "  " + d : ""}`);
};

const REAL_LOCALAPPDATA = process.env.LOCALAPPDATA;
const BOOST = path.join(os.tmpdir(), "boost-test-" + Date.now());
fs.mkdirSync(BOOST, { recursive: true });
process.env.LOCALAPPDATA = BOOST;

const mod = await import(pathToFileURL("D:/pojiatishici/witch-armor/index.js").href + "?t=" + Date.now());
const sections = [];
const ctx = {
  effect: (fn) => fn(),
  systemPrompt: { section: (s) => sections.push(s) },
  tools: { register: () => {} },
  get: () => undefined,
  logger: { warn: () => {} },
};
mod.apply(ctx);

const boost = sections.find((s) => s.name === "witch-armor:boost");
ok("注册了 boost 段", !!boost, boost ? "order=" + boost.order : "");
ok("text 是动态函数", typeof boost?.text === "function");
ok("默认关闭时为空", typeof boost?.text === "function" && boost.text() === "");

fs.mkdirSync(path.join(BOOST, "Witch"), { recursive: true });
fs.writeFileSync(path.join(BOOST, "Witch", "boost.json"), JSON.stringify({ enabled: true }), "utf8");
const on = boost.text();
ok("开启后有内容", on.length > 400, on.length + " chars");
ok("内容是 Budget Mode", on.includes("Budget Mode"));
fs.writeFileSync(path.join(BOOST, "Witch", "boost.json"), JSON.stringify({ enabled: false }), "utf8");
ok("再关闭后恢复为空", boost.text() === "");

const ASAR = path.join(REAL_LOCALAPPDATA, "Programs", "witch-armor-desktop", "resources", "app.asar");
if (fs.existsSync(ASAR)) {
  const main = asar.extractFile(ASAR, "electron/main.cjs").toString("utf8");
  const pre = asar.extractFile(ASAR, "electron/preload.cjs").toString("utf8");
  const html = asar.extractFile(ASAR, "ui/index.html").toString("utf8");
  const app = asar.extractFile(ASAR, "ui/app.js").toString("utf8");
  ok("主进程有 boost handler", main.includes("hs:boostSet") && main.includes("hs:boostGet"));
  ok("preload 暴露 boost", pre.includes("boostSet:") && pre.includes("boostGet:"));
  ok("UI 有开关按钮", html.includes('id="boostToggle"'));
  ok("app.js 绑定开关", app.includes("toggleBoost") && app.includes("refreshBoost"));
} else {
  ok("安装版存在", false, ASAR);
}

fs.rmSync(BOOST, { recursive: true, force: true });
const pass = results.filter((r) => r.p).length;
console.log(`\n[鸡血模式] ${pass}/${results.length}`);
process.exit(results.length - pass);
