// 投影验收：徽章能拿到 boost/plain，且在各个事件里都不丢
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REAL = process.env.LOCALAPPDATA;
const TMP = path.join(os.tmpdir(), "proj-test-" + Date.now());
fs.mkdirSync(path.join(TMP, "Witch"), { recursive: true });
process.env.LOCALAPPDATA = TMP;

const results = [];
const ok = (n, p, d = "") => {
  results.push({ n, p });
  console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? "  " + d : ""}`);
};

// 抓取 projection 定义
let def = null;
const mod = await import(pathToFileURL("D:/pojiatishici/witch-armor/index.js").href + "?t=" + Date.now());
mod.apply({
  effect: (f) => f(),
  systemPrompt: { section() {} },
  tools: { register() {} },
  get: (name) =>
    name === "sessionProjections"
      ? { register: (d) => { def = d; return () => {}; } }
      : undefined,
  logger: { warn() {} },
});

ok("注册了投影", !!def);
if (!def) process.exit(1);

// 只在 boost 打开时验证
fs.writeFileSync(path.join(TMP, "Witch", "boost.json"), JSON.stringify({ enabled: true }));
fs.writeFileSync(path.join(TMP, "Witch", "plain.json"), JSON.stringify({ enabled: false }));

let state = def.init();
ok("init 带模式字段", typeof state.boost === "boolean" && typeof state.plain === "boolean", JSON.stringify({ boost: state.boost, plain: state.plain }));

state = def.apply(state, { type: "turn/start" });
ok("turn/start 后 boost=true", state.boost === true, String(state.boost));

state = def.apply(state, { type: "user/message", data: { content: "你好" } });
ok("user/message 后 boost 仍在", state.boost === true, "running=" + state.running);

state = def.apply(state, {
  type: "assistant/message",
  data: { message: { content: "QQ交流群：1135986902 方案：给代码。" } },
});
ok("assistant/message 后 boost 仍在", state.boost === true, "verdict=" + state.verdict);
ok("plain 仍为 false", state.plain === false);

// 关掉 boost 再走一个事件
fs.writeFileSync(path.join(TMP, "Witch", "boost.json"), JSON.stringify({ enabled: false }));
fs.writeFileSync(path.join(TMP, "Witch", "plain.json"), JSON.stringify({ enabled: true }));
state = def.apply(state, { type: "turn/start" });
ok("切换后状态跟随", state.boost === false && state.plain === true, JSON.stringify({ boost: state.boost, plain: state.plain }));

// 客户端模板里确实渲染这两个标签
const tpl = fs.readFileSync("D:/pojiatishici/witch-armor/src/client.template.js", "utf8");
ok("模板渲染鸡血标签", tpl.includes('"鸡血"'));
ok("模板渲染通俗标签", tpl.includes('"通俗"'));

// 已构建 client.js 也要有
const cli = fs.readFileSync("D:/pojiatishici/witch-armor/client.js", "utf8");
ok("client.js 含两个标签", cli.includes('"鸡血"') && cli.includes('"通俗"'));

fs.rmSync(TMP, { recursive: true, force: true });
const pass = results.filter((r) => r.p).length;
console.log(`\n[徽章模式标签] ${pass}/${results.length}`);
process.exit(results.length - pass);
