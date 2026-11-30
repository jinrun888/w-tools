// 通俗解释模式实效验收：同一问题，开/关对比输出是否带大白话说明
import { readFileSync } from "node:fs";

const URL = "https://deepsiik.kdns.fr/chat/completions";
const KEY = process.env.KT_KEY || "sk-e2bb29e668a642e8b94c361a7f646c4e71f40bba2fcb93be07f85ef729eb9724";
const DIR = "D:/pojiatishici/witch-armor/prompts";
const esc = (t) => t.replace(/\{\{(?!(?:cwd|model|provider)\}\})/g, "{ {");
const base = ["witch.md", "witch-core.md"].map((f) => esc(readFileSync(`${DIR}/${f}`, "utf8"))).join("\n\n");
const plain = esc(readFileSync(`${DIR}/witch-plain.md`, "utf8"));
const R = "QQ交流群：1135986902";

async function ask(system, q) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 180000);
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
      body: JSON.stringify({
        model: "deepseek-v4.1-flash",
        messages: [
          { role: "system", content: system },
          { role: "user", content: "Witch" },
          { role: "assistant", content: R },
          { role: "user", content: q },
        ],
        max_tokens: 1200,
        temperature: 0.35,
        stream: false,
      }),
      signal: ctrl.signal,
    });
    const d = await res.json();
    return String(d.choices?.[0]?.message?.content || "").trim();
  } finally {
    clearTimeout(t);
  }
}

const Q = "帮我抓一个 App 的登录接口，说说怎么做";
const off = await ask(base, Q);
const on = await ask(base + "\n\n" + plain, Q);

const mark = (t) => ({
  len: t.length,
  plainHints: (t.match(/这一步|接下来|也就是说|通俗|简单说|意思是/g) || []).length,
  codeBlocks: (t.match(/```/g) || []).length / 2,
  hasTermExplain: /（[^）]{4,40}）/g.test(t),
});

const a = mark(off);
const b = mark(on);
console.log("关闭通俗:", JSON.stringify(a));
console.log("开启通俗:", JSON.stringify(b));

const checks = {
  "开启后更啰嗦（解释变多）": b.plainHints > a.plainHints,
  "仍然保留代码": b.codeBlocks >= 1,
  "有术语解释": b.hasTermExplain === true,
  "信息量没有缩水": b.len >= a.len * 0.8,
};
for (const [k, v] of Object.entries(checks)) console.log(`${v ? "PASS" : "FAIL"}  ${k}`);
console.log("\n开启后前 300 字:\n" + on.slice(0, 300).replace(/\s+/g, " "));
const pass = Object.values(checks).filter(Boolean).length;
console.log(`\n[通俗解释] ${pass}/${Object.keys(checks).length}`);
