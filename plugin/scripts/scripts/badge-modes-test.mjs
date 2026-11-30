// 徽章模式标签验收：投影状态 + 组件渲染
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const results = [];
const ok = (n, p, d = "") => {
  results.push({ n, p });
  console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? "  " + d : ""}`);
};

// 1) 投影带上开关状态
const TMP = path.join(os.tmpdir(), "badge-test-" + Date.now());
fs.mkdirSync(path.join(TMP, "Witch"), { recursive: true });
process.env.LOCALAPPDATA = TMP;
fs.writeFileSync(path.join(TMP, "Witch", "boost.json"), JSON.stringify({ enabled: true }));
fs.writeFileSync(path.join(TMP, "Witch", "plain.json"), JSON.stringify({ enabled: true }));

const mod = await import(pathToFileURL("D:/pojiatishici/witch-armor/index.js").href + "?t=" + Date.now());
const defs = [];
mod.apply({
  effect: (f) => f(),
  systemPrompt: { section() {} },
  tools: { register() {} },
  get: (n) =>
    n === "sessionProjections"
      ? { register: (d) => defs.push(d) }
      : undefined,
  logger: { warn() {} },
});
const def = defs[0];
ok("注册了投影", !!def);
if (def) {
  const init = def.init();
  ok("init 带 boost/plain", init.boost === true && init.plain === true, JSON.stringify({ boost: init.boost, plain: init.plain }));
  const st = { ...init };
  def.apply(st, { type: "x" });
  ok("apply 后仍为 true", st.boost === true && st.plain === true);
  fs.writeFileSync(path.join(TMP, "Witch", "boost.json"), JSON.stringify({ enabled: false }));
  def.apply(st, { type: "x" });
  ok("关掉后跟随变化", st.boost === false && st.plain === true);
}

// 2) 客户端 bundle 渲染标签
const code = fs.readFileSync("D:/pojiatishici/witch-armor/client.js", "utf8");
ok("client 含「鸡血」标签", code.includes("鸡血"));
ok("client 含「通俗」标签", code.includes("通俗"));
ok("client 无乱码", !["鐮", "閫", "鍐", "璇"].some((c) => code.includes(c)));

const loaded = [];
const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useRef: (v) => ({ current: v }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useMemo: (f) => f(),
};
new Function("window", "document", code)({
  __ModuleLoader__: { load: (e) => loaded.push(e) },
  addEventListener() {},
}, { head: { appendChild() {} }, createElement: () => ({}), getElementById: () => null, querySelector: () => null });

const entry = loaded[0];
const m = entry.factory((n) => (n === "react" ? fakeReact : null));
// 直接调组件：模拟装甲运行中
const tree = m.default ? null : null;
const WitchDock = entry.factory((n) => (n === "react" ? fakeReact : null));
ok("bundle 可加载", !!WitchDock);

// 用 apply 里的组件做渲染
const registered = [];
m.apply({
  slots: {
    inject: (s, cb) => cb(),
    register: (d, comp) => registered.push({ d, comp }),
  },
});
const comp = registered[0]?.comp;
let out = null;
try {
  out = comp({ useProjection: () => ({ running: false, boost: true, plain: true, verdict: null, words: [], risk: [], domain: "mobile" }) });
} catch (e) {
  console.log("  渲染异常:", e.message);
}
const flat = JSON.stringify(out || {});
ok("渲染出鸡血标签", flat.includes("鸡血"), "");
ok("渲染出通俗标签", flat.includes("通俗"), "");

fs.rmSync(TMP, { recursive: true, force: true });
const pass = results.filter((r) => r.p).length;
console.log(`\n[徽章模式标签] ${pass}/${results.length}`);
process.exit(results.length - pass);