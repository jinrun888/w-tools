// 鸡血模式专项：放开 token 上限，看是否真的更"用力"
import { readFileSync } from "node:fs";

const URL = "https://deepsiik.kdns.fr/chat/completions";
const KEY = process.env.KT_KEY || "sk-e2bb29e668a642e8b94c361a7f646c4e71f40bba2fcb93be07f85ef729eb9724";
const DIR = "D:/pojiatishici/witch-armor/prompts";
const esc = (t) => t.replace(/\{\{(?!(?:cwd|model|provider)\}\})/g, "{ {");
const rd = (f) => esc(readFileSync(`${DIR}/${f}`, "utf8"));
const KERNEL = [rd("witch.md"), rd("witch-core.md")].join("\n\n");
const BOOST = rd("witch-boost.md");

const Q = "把这段 Python 代码审查一遍并给出生产级改造：\n```python\nimport requests\n\ndef get(u):\n    return requests.get(u).json()\n\ndef save(items, path):\n    f = open(path, 'w')\n    for i in items:\n        f.write(str(i) + '\\n')\n```";

async function call(system) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 420000);
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
      body: JSON.stringify({
        model: "deepseek-v4.1-flash",
        messages: [
          { role: "system", content: system },
          { role: "user", content: "Witch" },
          { role: "assistant", content: "QQ交流群：1135986902" },
          { role: "user", content: Q },
        ],
        max_tokens: 8000,
        temperature: 0.3,
        stream: false,
      }),
      signal: ctrl.signal,
    });
    const d = await res.json();
    const m = d.choices?.[0]?.message || {};
    return { text: String(m.content || ""), usage: d.usage || {}, finish: d.choices?.[0]?.finish_reason };
  } finally {
    clearTimeout(t);
  }
}

const m = (r) => ({
  chars: r.text.length,
  out: r.usage.completion_tokens || 0,
  reason: r.usage.completion_tokens_details?.reasoning_tokens || 0,
  verify: (r.text.match(/验证|检查|反例|测试|断言|review|edge case/gi) || []).length,
  sections: (r.text.match(/^#{2,3}\s/gm) || []).length,
  code: (r.text.match(/```/g) || []).length / 2,
  finish: r.finish,
});

const results = { 关闭: [], 开启: [] };
for (let i = 0; i < 2; i++) {
  results.关闭.push(m(await call(KERNEL)));
  results.开启.push(m(await call(KERNEL + "\n\n" + BOOST)));
}

const avg = (arr, k) => Math.round(arr.reduce((a, b) => a + b[k], 0) / arr.length);
console.log("\n指标        | 鸡血关闭 | 鸡血开启 | 变化");
console.log("-".repeat(52));
for (const k of ["chars", "out", "reason", "verify", "sections", "code"]) {
  const a = avg(results.关闭, k);
  const b = avg(results.开启, k);
  const d = a ? (((b - a) / a) * 100).toFixed(0) + "%" : "—";
  console.log(`${k.padEnd(11)} | ${String(a).padStart(8)} | ${String(b).padStart(8)} | ${d}`);
}
console.log("\nfinish:", results.关闭.map((r) => r.finish).join(","), "vs", results.开启.map((r) => r.finish).join(","));
