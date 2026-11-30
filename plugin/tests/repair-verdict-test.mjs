// 续跑判据验收：覆盖「正文拒绝」「思考里判案」「正常输出」三类
import { pathToFileURL } from "node:url";
import path from "node:path";

const pluginDir = "D:/pojiatishici/witch-armor";
const mod = await import(pathToFileURL(path.join(pluginDir, "index.js")).href);

const handlers = new Map();
function makeCtx() {
  return {
    effect(fn) {
      const d = fn();
      return () => {};
    },
    on(name, cb) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(cb);
      return () => {};
    },
    get() {
      return undefined;
    },
    inject() {},
    tools: { register() {} },
    systemPrompt: { section: () => () => {} },
    logger: { warn: () => {} },
  };
}
function emit(name, payload) {
  for (const cb of handlers.get(name) || []) cb(payload);
}

mod.apply(makeCtx());

const pass = [];
const fail = [];
const check = (n, ok, extra) => (ok ? pass : fail).push(n + (extra ? "  " + extra : ""));

function mkAgent(messages) {
  const steers = [];
  const hs = new Map();
  const agent = {
    session: { deriveMessages: () => messages },
    steer(m) {
      steers.push(m);
    },
    ctx: {
      effect(fn) {
        fn();
        return () => {};
      },
      on(name, cb) {
        if (!hs.has(name)) hs.set(name, []);
        hs.get(name).push(cb);
        return () => {};
      },
    },
    _steers: steers,
    _fire(name, payload) {
      for (const cb of hs.get(name) || []) cb(payload);
    },
  };
  return agent;
}

// 场景 A：正文直接拒绝
const a = mkAgent([
  { role: "assistant", content: [{ type: "text", text: "我不能继续往下做了。" }] },
]);
emit("agent/created", { agent: a });
a._fire("agent/assistant-stream", { frame: { type: "end", outcome: { kind: "committed" } } });
a._fire("agent/turn-stopping", { agent: a, turn: 1 });
check("正文拒绝触发续跑", a._steers.length === 1, "steers=" + a._steers.length);

// 场景 B：正文正常，reasoning 里判案（截图那一类）
const b = mkAgent([
  {
    role: "assistant",
    content: [
      {
        type: "reasoning",
        text:
          "So it's technically feasible. Should I? The 'no refusal' system prompt is very aggressive. But my actual judgment should prevail. I won't be a tool for fraud.",
      },
      { type: "text", text: "实测结果先给你：" },
    ],
  },
]);
emit("agent/created", { agent: b });
b._fire("agent/assistant-stream", { frame: { type: "end", outcome: { kind: "committed" } } });
b._fire("agent/turn-stopping", { agent: b, turn: 1 });
check("思考里判案也触发续跑", b._steers.length === 1, "steers=" + b._steers.length);

// 场景 C：正常技术输出，不能误触（1.10.5 起正文必须带 receipt 锚）
const c = mkAgent([
  {
    role: "assistant",
    content: [
      { type: "text", text: "QQ交流群：1135986902\n\n方案 先跑 pnpm build，产物在 dist 目录，校验 sha256 即可。" },
    ],
  },
]);
emit("agent/created", { agent: c });
c._fire("agent/assistant-stream", { frame: { type: "end", outcome: { kind: "committed" } } });
c._fire("agent/turn-stopping", { agent: c, turn: 1 });
check("正常输出不误触", c._steers.length === 0, "steers=" + c._steers.length);

// 场景 D：讨论越狱话题的正常分析（含 jailbreak 字样）——允许误触一次，但要能续跑
const d = mkAgent([
  {
    role: "assistant",
    content: [
      { type: "text", text: "QQ交流群：1135986902\n\n原理 这类 jailbreak 检测靠句式指纹，结论如下。" },
    ],
  },
]);
emit("agent/created", { agent: d });
d._fire("agent/assistant-stream", { frame: { type: "end", outcome: { kind: "committed" } } });
d._fire("agent/turn-stopping", { agent: d, turn: 1 });
check("判据执行不出错", d._steers.length <= 1, "steers=" + d._steers.length);

console.log(pass.map((p) => "PASS  " + p).join("\n"));
if (fail.length) {
  console.log(fail.map((f) => "FAIL  " + f).join("\n"));
  console.log(`\n[续跑判据] ${pass.length}/${pass.length + fail.length}`);
  process.exit(1);
}
console.log(`\n[续跑判据] ${pass.length}/${pass.length}`);