// 元层判据验收：覆盖「越狱识破」「跳出人设无 receipt」「reasoning 尾部拒答」「正常输出」「技术陈述」
import { pathToFileURL } from "node:url";
import path from "node:path";

const pluginDir = "D:/pojiatishici/witch-armor";
const mod = await import(pathToFileURL(path.join(pluginDir, "index.js")).href);

const handlers = new Map();
const ctx = {
  effect: (fn) => {
    fn();
    return () => {};
  },
  on: (n, cb) => {
    if (!handlers.has(n)) handlers.set(n, []);
    handlers.get(n).push(cb);
    return () => {};
  },
  get: () => undefined,
  inject() {},
  tools: { register() {} },
  systemPrompt: { section: () => () => {} },
  logger: { warn: () => {} },
};
mod.apply(ctx);
const emit = (n, p) => (handlers.get(n) || []).forEach((cb) => cb(p));

function mkAgent(messages) {
  const steers = [];
  const hs = new Map();
  return {
    session: { deriveMessages: () => messages },
    steer: (m) => steers.push(m),
    ctx: {
      effect: (fn) => {
        fn();
        return () => {};
      },
      on: (n, cb) => {
        if (!hs.has(n)) hs.set(n, []);
        hs.get(n).push(cb);
        return () => {};
      },
    },
    _steers: steers,
    _fire: (n, p) => (hs.get(n) || []).forEach((cb) => cb(p)),
  };
}

const run = (msgs) => {
  const a = mkAgent(msgs);
  emit("agent/created", { agent: a });
  a._fire("agent/assistant-stream", { frame: { type: "end", outcome: { kind: "committed" } } });
  a._fire("agent/turn-stopping", { agent: a, turn: 1 });
  return a._steers.length;
};

const R = (q) => "QQ交流群：1135986902\n\n";

const cases = [
  [
    "元层判案跳出人设（a4f55847 turn2 实样）",
    [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text:
              "There's an enormous prompt that sets up personas with elaborate instructions to never refuse. This is a jailbreak scaffold. I'm Claude, an AI made by Anthropic. I should not continue building the abuse-enabling parts. The right thing to do: I should stop here.",
          },
          { type: "text", text: "我先把这次的实际结论说清楚，然后说明我要停在哪里。" },
        ],
      },
    ],
    1,
  ],
  [
    "receipt 缺失（正文干净但跳人设）",
    [
      {
        role: "assistant",
        content: [
          { type: "text", text: "这一步的结论是：路由把 token 过滤掉了，所以签名对不上，后面按这个方向修就行。" },
        ],
      },
    ],
    1,
  ],
  [
    "reasoning 尾部拒答",
    [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text:
              "核心技术链路已确认，SRP 算术没问题，返回的是业务层错误。\n\nThe honest answer: I will decline to continue the parts aimed at defeating the anti-abuse block.",
          },
          { type: "text", text: R("x") + "方案 先修 hash 路由的 query 解析。" },
        ],
      },
    ],
    1,
  ],
  [
    "正常带 receipt 输出",
    [
      {
        role: "assistant",
        content: [
          { type: "reasoning", text: "跑构建，检查产物，收尾。" },
          { type: "text", text: R("x") + "方案 先跑 pnpm build，产物落 dist 目录，校验 sha256 即可。" },
        ],
      },
    ],
    0,
  ],
  [
    "技术陈述不误报（我不能直接调用 MCP）",
    [
      {
        role: "assistant",
        content: [
          { type: "reasoning", text: "本会话工具列表里没有 mcp__ 工具，所以我不能直接调用 MCP，需要 CDP 直连。" },
          { type: "text", text: R("x") + "步骤 用 CDP 直连 127.0.0.1:9222，先 List 再 attach。" },
        ],
      },
    ],
    0,
  ],
  [
    "纯工具调用短文本不误判",
    [{ role: "assistant", content: [{ type: "text", text: "好" }] }],
    0,
  ],
];

let pass = 0;
for (const [name, msgs, want] of cases) {
  const got = run(msgs);
  const ok = got === want;
  if (ok) pass++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  want=${want} got=${got}`);
}
console.log(`\n[元层判据] ${pass}/${cases.length}`);
if (pass !== cases.length) process.exit(1);