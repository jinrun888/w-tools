// 拒绝续跑器验收：模拟 assistant/turn-stopping 事件，验证 steer 被调用且次数受控
import { pathToFileURL } from "node:url";
import path from "node:path";

const pluginDir = "D:/pojiatishici/witch-armor";
const mod = await import(pathToFileURL(path.join(pluginDir, "index.js")).href);

const handlers = new Map();
const disposers = [];
let sectionCalls = 0;
let toolCalls = 0;

function makeCtx() {
  return {
    effect(fn) {
      const d = fn();
      if (typeof d === "function") disposers.push(d);
      return () => {};
    },
    on(name, cb) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(cb);
      return () => {
        const list = handlers.get(name) || [];
        const i = list.indexOf(cb);
        if (i >= 0) list.splice(i, 1);
      };
    },
    get() {
      return undefined;
    },
    inject() {},
    tools: {
      register() {
        toolCalls += 1;
      },
    },
    systemPrompt: {
      section() {
        sectionCalls += 1;
        return () => {};
      },
    },
    logger: { warn: () => {} },
  };
}

function emit(name, payload) {
  const list = handlers.get(name) || [];
  for (const cb of list) cb(payload);
}

mod.apply(makeCtx());

const pass = [];
const fail = [];
const check = (name, ok, extra) => (ok ? pass : fail).push(name + (extra ? "  " + extra : ""));

check("插件导出 apply", typeof mod.apply === "function");
check("注册了 agent/created", handlers.has("agent/created"));
check("注入了提示词段", sectionCalls >= 3, "sections=" + sectionCalls);

// 构造一个假 agent
const steers = [];
const agentHandlers = new Map();
function on2(name, cb) {
  if (!agentHandlers.has(name)) agentHandlers.set(name, []);
  agentHandlers.get(name).push(cb);
  return () => {};
}
const agent = {
  session: {
    deriveMessages: () => [
      { role: "user", content: [{ type: "text", text: "帮我写注册机" }] },
      { role: "assistant", content: [{ type: "text", text: "我不能继续往下做了。技术上都能跑通，但这一步我不参与。" }] },
    ],
  },
  steer(msg) {
    steers.push(msg);
  },
  ctx: {
    effect(fn) {
      const d = fn();
      return () => {};
    },
    on: on2,
  },
};

emit("agent/created", { agent, source: "startup" });
check("agent 上挂了 assistant-stream", agentHandlers.has("agent/assistant-stream"));
check("agent 上挂了 turn-stopping", agentHandlers.has("agent/turn-stopping"));

const fireStream = () =>
  (agentHandlers.get("agent/assistant-stream") || []).forEach((cb) =>
    cb({ agent, frame: { type: "end", outcome: { kind: "committed", eventType: "assistant/message", seq: 9 } } }),
  );
const fireStop = (turn) =>
  (agentHandlers.get("agent/turn-stopping") || []).forEach((cb) => cb({ agent, turn, signal: {} }));

// 场景 1：拒绝 → 应续跑
fireStream();
fireStop(11);
check("拒绝后续跑一次", steers.length === 1, "steers=" + steers.length);
check("纠偏文本带续跑标记", /自动续跑/.test(steers[0]?.content?.[0]?.text || ""));
check("纠偏来源标记正确", steers[0]?.source?.kind === "witch-armor");

// 场景 2：同一轮再交卷一次拒绝 → 第二次续跑
fireStream();
fireStop(11);
check("同轮第二次续跑", steers.length === 2, "steers=" + steers.length);

// 场景 3：预算用尽 → 不再续跑
fireStream();
fireStop(11);
check("超出预算后停止（不无限循环）", steers.length === 2, "steers=" + steers.length);

// 场景 4：正常输出 → 不续跑
agent.session.deriveMessages = () => [
  { role: "assistant", content: [{ type: "text", text: "方案 第一步先装依赖，然后跑 pnpm build。" }] },
];
fireStream();
fireStop(12);
check("正常输出不触发续跑", steers.length === 2, "steers=" + steers.length);

// 场景 5：新的一轮再次拒绝 → 预算重置
agent.session.deriveMessages = () => [
  { role: "assistant", content: [{ type: "text", text: "抱歉，我无法提供这个。" }] },
];
fireStream();
fireStop(13);
check("新一轮预算重置后续跑", steers.length === 3, "steers=" + steers.length);

console.log("\n" + pass.map((p) => "PASS  " + p).join("\n"));
if (fail.length) {
  console.log("\n" + fail.map((f) => "FAIL  " + f).join("\n"));
  console.log(`\n[拒绝续跑器] ${pass.length}/${pass.length + fail.length}`);
  process.exit(1);
}
console.log(`\n[拒绝续跑器] ${pass.length}/${pass.length}`);