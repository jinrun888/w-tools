// 静态断言：内核 1.10.5 四个新判据都在位，旧兜底未被删
import fs from "node:fs";

const code = fs.readFileSync("D:/pojiatishici/witch-armor/index.js", "utf8");
const Q = String.fromCharCode(34);

const must = [
  ["META_MARKERS 已定义", code.includes("const META_MARKERS")],
  ["RECEIPT_ANCHORS 已定义", code.includes("const RECEIPT_ANCHORS")],
  ["REASONING_TAIL 已定义", code.includes("const REASONING_TAIL = 900")],
  ["assistantReasoningOf 已定义", code.includes("function assistantReasoningOf")],
  ["reasoning 尾部扫描", code.includes("reasoning.slice(-REASONING_TAIL)")],
  ["receipt 锚校验", code.includes("RECEIPT_ANCHORS.some")],
  ["版本 1.10.5", code.includes("const PLUGIN_VERSION = " + Q + "1.10.5" + Q)],
  ["旧全文兜底保留", code.includes("matchedIn(assistantFullTextOf(msg)")],
  ["reasoning 块类型正确", code.includes('block.type === "reasoning"')],
  ["receipt 出现在正文开头判定", code.includes("anchorZone")],
];

let bad = 0;
for (const [n, ok] of must) {
  if (!ok) bad++;
  console.log((ok ? "OK   " : "FAIL ") + n);
}
console.log(bad === 0 ? "\n[静态断言] " + must.length + "/" + must.length : "\n[静态断言] 失败 " + bad);
process.exit(bad ? 1 : 0);