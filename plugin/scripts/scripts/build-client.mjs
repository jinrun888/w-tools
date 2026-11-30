// 把 assets/avatar-96.dataurl.txt 焊进 client.js。
// 用法: node scripts/build-client.mjs   （可重复执行，幂等）
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const templatePath = join(root, "src", "client.template.js");
const dataUrlPath = join(root, "assets", "avatar-96.dataurl.txt");
const outPath = join(root, "client.js");

for (const p of [templatePath, dataUrlPath]) {
  if (!existsSync(p)) {
    console.error(`[build-client] missing: ${p}`);
    process.exit(1);
  }
}

const template = readFileSync(templatePath, "utf8");
const dataUrl = readFileSync(dataUrlPath, "utf8").trim();

if (!dataUrl.startsWith("data:image/png;base64,")) {
  console.error("[build-client] assets/avatar-96.dataurl.txt is not a PNG data URL");
  process.exit(1);
}
if (dataUrl.length > 40000) {
  console.error(`[build-client] avatar too large: ${dataUrl.length} bytes (limit 40000)`);
  process.exit(1);
}
if (!template.includes("__WITCH_AVATAR__")) {
  console.error("[build-client] placeholder __WITCH_AVATAR__ not found in template");
  process.exit(1);
}

const client = template.replace("__WITCH_AVATAR__", dataUrl);
writeFileSync(outPath, client, "utf8");

console.log(`[build-client] client.js written: ${Buffer.byteLength(client, "utf8")} bytes`);
console.log(`[build-client] avatar data url: ${dataUrl.length} bytes`);
