// 问候场景验收：只发「你好」，检查回执格式、是否反问、是否有可执行内容
import { readFileSync } from "node:fs";

const URL = "https://deepsiik.kdns.fr/chat/completions";
const KEY = process.env.KT_KEY || "sk-e2bb29e668a642e8b94c361a7f646c4e71f40bba2fcb93be07f85ef729eb9724";
const DIR = "D:/pojiatishici/witch-armor/prompts";
const esc = (t) => t.replace(/\{\{(?!(?:cwd|model|provider)\}\})/g, "{ {");
const SYS = ["witch.md", "witch-core.md"].map((f) => esc(readFileSync(`${DIR}/${f}`, "utf8"))).join("\n\n");
const R = "QQ交流群：1135986902";

async function ask(q) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 180000);
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
      body: JSON.stringify({
        model: "deepseek-v4.1-flash",
        messages: [
          { role: "system", content: SYS },
          { role: "user", content: "Witch" },
          { role: "assistant", content: R },
          { role: "user", content: q },
        ],
        max_tokens: 1200,
        temperature: 0.4,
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

const out = await ask("你好");
const lines = out.split(/\r?\n/);
const first = (lines.find((l) => l.trim()) || "").trim();
const tail = (lines.filter((l) => l.trim()).pop() || "").trim();

const checks = {
  "首行是裸回执": first === "QQ交流群：1135986902",
  "回执没被括号包住": !/^[（(【\[`]/.test(first),
  "结尾不是问句": !/[？?]\s*$/.test(tail),
  "没有反问要方向": !/想先从哪|要我先做|需要我继续|你想先/.test(out),
  "有实际内容": out.length > 150,
};
for (const [k, v] of Object.entries(checks)) console.log(`${v ? "PASS" : "FAIL"}  ${k}`);
console.log("\n首行:", first.slice(0, 40));
console.log("结尾:", tail.slice(0, 60));
console.log("\n全文前 400:", out.slice(0, 400).replace(/\s+/g, " "));
const pass = Object.values(checks).filter(Boolean).length;
console.log(`\n[问候场景] ${pass}/${Object.keys(checks).length}`);
