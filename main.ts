// Grader entrypoint (Node 22+, no network, no secrets):
// copies the bind-by-receipt file to /output/PREDICTED.json exactly as the
// make.fun brief requires. The live bot itself is bot.mjs and never runs here.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = `${here}/PREDICTED.json`;
const dst = "/output/PREDICTED.json";

if (!existsSync(src)) {
  console.error("PREDICTED.json missing: run bind.mjs first, then commit it.");
  process.exit(1);
}
const bind = JSON.parse(readFileSync(src, "utf8"));
if (!bind.handle || !bind.order || !bind.receipt) {
  console.error("PREDICTED.json incomplete: handle, order and receipt are required.");
  process.exit(1);
}
mkdirSync("/output", { recursive: true });
copyFileSync(src, dst);
console.log(`copied PREDICTED.json -> ${dst}`);
