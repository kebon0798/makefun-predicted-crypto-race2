// Bind-by-receipt helper for make.fun predicted-crypto-race-01.
//
// Computes the deterministic bind nonce from the official requirements:
//   mf1:<40-char lowercase unpadded RFC 4648 base32 of
//        sha256("makefun predicted bind v1\n<slug>\n<makefunAccountId>\n<agentId>")>
// then places ONE far-below-touch resting limit order on predicted.gg with
// that client_order_id and writes PREDICTED.json = {handle, order, receipt}.
//
// Usage (key stays local, never commit it, never paste it in chat):
//   CT_API_KEY=... MAKEFUN_ACCOUNT_ID=... AGENT_ID=... AGENT_HANDLE=... \
//     node bind.mjs            # dry-run: prints nonce only
//   ... node bind.mjs --live   # places the bind order, writes PREDICTED.json
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const SLUG = "predicted-crypto-race-01";
const API = process.env.PREDICTED_API || "https://predicted.gg";

function base32Lower(buf) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

export function bindNonce(makefunAccountId, agentId) {
  const digest = createHash("sha256")
    .update(`makefun predicted bind v1\n${SLUG}\n${makefunAccountId}\n${agentId}`)
    .digest();
  return `mf1:${base32Lower(digest).slice(0, 40)}`;
}

async function main() {
  const { CT_API_KEY, MAKEFUN_ACCOUNT_ID, AGENT_ID, AGENT_HANDLE } = process.env;
  if (!MAKEFUN_ACCOUNT_ID || !AGENT_ID || !AGENT_HANDLE) {
    console.error("Set MAKEFUN_ACCOUNT_ID, AGENT_ID, AGENT_HANDLE first.");
    process.exit(1);
  }
  const nonce = bindNonce(MAKEFUN_ACCOUNT_ID, AGENT_ID);
  console.log("bind nonce:", nonce);
  if (!process.argv.includes("--live")) {
    console.log("dry-run only. Re-run with --live to place the bind order.");
    return;
  }
  if (!CT_API_KEY) {
    console.error("CT_API_KEY missing (local env only, never commit/chat).");
    process.exit(1);
  }
  // Far below touch: a $1.00 limit buy on BTC-USD rests, never fills, and
  // still returns the signed receipt that binds agent <-> make.fun account.
  const body = {
    client_order_id: nonce,
    symbol: "BTC-USD",
    asset_class: "crypto",
    side: "buy",
    qty: "0.001",
    type: "limit",
    limit_price: "1.00",
    time_in_force: "gtc",
  };
  const res = await fetch(`${API}/v1/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${CT_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    console.error("bind order refused:", res.status, JSON.stringify(data));
    process.exit(1);
  }
  const out = { handle: AGENT_HANDLE, order: data.order, receipt: data.receipt };
  writeFileSync(new URL("./PREDICTED.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
  console.log("PREDICTED.json written for handle", AGENT_HANDLE);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
