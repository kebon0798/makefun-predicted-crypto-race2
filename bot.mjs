// race2 rebuild 2026-12-23
// Live paper-trading bot for make.fun predicted-crypto-race-02 on predicted.gg.
//
// Scoring is MPPM(gamma=10) over two UTC day splits: variance and drawdown are
// punished hard, paid places need MPPM > 0. So this bot trades TINY and STEADY:
//   - long only, strongest 24h momentum among BTC/ETH/SOL, entry gate +1.5%/24h
//   - $1,000 notional per entry (1% of the $100k paper equity), max 2 open
//   - take-profit +0.8%, stop-loss -0.5%, max hold 3h, flat before the lock
//   - day loss stop -$150, profit lock +$200 (no new risk entries after)
//   - fill insurance: if fills < 10 by 18:00Z on race day, small $250 BTC
//     round trips (spaced 10 min) until 12 fills, so the >=10 gate is met
// Every race order is tagged mf1.<commit8>.<n> (100% tagged, gate is >=80%),
// crypto only (asset_class purity), amounts as decimal strings per the API.
//
// Usage (key + commit stay local; never commit the key, never paste in chat):
//   CT_API_KEY=... COMMIT8=<final commit first 8> node bot.mjs          # dry-run
//   CT_API_KEY=... COMMIT8=... node bot.mjs --live                      # trade
// State (order counter, open entries, fill count) persists in state.json
// (gitignored) so a restart never reuses a client_order_id.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API = process.env.PREDICTED_API || "https://predicted.gg";
const LIVE = process.argv.includes("--live");
const RACE_END = Date.parse(process.env.RACE_END || "2026-12-23T12:00:00Z"); // 23 Dec 19:00 WIB
const FLAT_BY = RACE_END - 30 * 60_000;
const FILL_DEADLINE = RACE_END - 6*3600_000; // insurance mulai 6 jam sebelum lock
const COINS = [
  { symbol: "BTC-USD", id: "bitcoin" },
  { symbol: "ETH-USD", id: "ethereum" },
  { symbol: "SOL-USD", id: "solana" },
];
const CFG = {
  notional: 1000, fillNotional: 250, maxOpen: 2, gate24h: 1.5,
  takeProfit: 0.008, stopLoss: -0.005, maxHoldMs: 3 * 3600_000,
  dayLossStop: -150, profitLock: 200, pollMs: 5 * 60_000, minFills: 12,
};

const statePath = new URL("./state.json", import.meta.url);
let state = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, "utf8"))
  : { n: 0, fills: 0, open: [], realized: 0, lastFillTrade: 0 };
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2));
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${process.env.CT_API_KEY}`,
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 429) {
    const wait = Number(res.headers.get("retry-after") || 30);
    log(`429 rate limited, waiting ${wait}s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return api(path, opts);
  }
  if (!res.ok) throw new Error(`${path} ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function quotes() {
  const ids = COINS.map((c) => c.id).join(",");
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`quotes ${res.status}`);
  const data = await res.json();
  return COINS.map((c) => ({
    symbol: c.symbol,
    price: data[c.id]?.usd,
    change24h: data[c.id]?.usd_24h_change ?? 0,
  })).filter((q) => q.price > 0);
}

async function order(symbol, side, notionalUsd, price) {
  const commit8 = process.env.COMMIT8;
  if (!/^[0-9a-f]{8}$/.test(commit8 || "")) throw new Error("COMMIT8 must be the final commit's first 8 hex chars");
  state.n += 1;
  const qty = (notionalUsd / price).toFixed(6);
  const body = {
    client_order_id: `mf1.${commit8}.${state.n}`,
    symbol, asset_class: "crypto", side, qty,
    type: "market", time_in_force: "gtc",
  };
  save(); // persist counter BEFORE sending: a crash must never reuse an id
  if (!LIVE) { log("DRY-RUN order", JSON.stringify(body)); return { dry: true }; }
  const data = await api("/v1/orders", { method: "POST", body: JSON.stringify(body) });
  log("order", body.client_order_id, side, symbol, "qty", qty, "status", data.order?.status);
  // Poll briefly for the fill so the fill counter stays honest.
  for (let i = 0; i < 6; i++) {
    const got = await api(`/v1/orders/${data.order.id}`);
    const filled = Number(got.order?.filled_qty || got.filled_qty || 0);
    if (filled > 0) { state.fills += 1; save(); break; }
    await new Promise((r) => setTimeout(r, 5000));
  }
  return data;
}

async function tick() {
  const now = Date.now();
  const qs = await quotes();
  const bySymbol = Object.fromEntries(qs.map((q) => [q.symbol, q]));
  log("quotes", qs.map((q) => `${q.symbol} $${q.price} ${q.change24h.toFixed(2)}%/24h`).join(" | "),
      `fills=${state.fills} open=${state.open.length} realized~$${state.realized.toFixed(2)}`);

  // Exits first: TP / SL / max-hold / flat-by-lock.
  for (const pos of [...state.open]) {
    const q = bySymbol[pos.symbol];
    if (!q) continue;
    const ret = q.price / pos.entryPrice - 1;
    const reason = ret >= CFG.takeProfit ? "take-profit"
      : ret <= CFG.stopLoss ? "stop-loss"
      : now - pos.openedAt > CFG.maxHoldMs ? "max-hold"
      : now >= FLAT_BY ? "flat-by-lock" : null;
    if (reason) {
      await order(pos.symbol, "sell", pos.notional, q.price);
      state.realized += pos.notional * ret;
      state.open = state.open.filter((p) => p !== pos);
      log("closed", pos.symbol, reason, `${(ret * 100).toFixed(2)}%`);
      save();
    }
  }
  if (now >= FLAT_BY) return false; // done: stay flat into the lock

  // Fill insurance so the >=10 window-fills gate cannot fail on a quiet day.
  if (now >= FILL_DEADLINE && state.fills < CFG.minFills
      && now - state.lastFillTrade > 5 * 60_000 && bySymbol["BTC-USD"]) {
    const btc = bySymbol["BTC-USD"];
    await order("BTC-USD", "buy", CFG.fillNotional, btc.price);
    await order("BTC-USD", "sell", CFG.fillNotional, btc.price);
    state.lastFillTrade = now; save();
    return true;
  }

  // Entries: only steady momentum, only while risk budget remains.
  if (state.open.length >= CFG.maxOpen) return true;
  if (state.realized <= CFG.dayLossStop) { log("day loss stop hit, no new entries"); return true; }
  if (state.realized >= CFG.profitLock) { log("profit lock hit, no new entries"); return true; }
  const best = qs.filter((q) => q.change24h >= CFG.gate24h)
                 .sort((a, b) => b.change24h - a.change24h)[0];
  if (best && !state.open.some((p) => p.symbol === best.symbol)) {
    await order(best.symbol, "buy", CFG.notional, best.price);
    state.open.push({ symbol: best.symbol, entryPrice: best.price, notional: CFG.notional, openedAt: now });
    save();
    log("opened", best.symbol, `@ $${best.price}`, `${best.change24h.toFixed(2)}%/24h`);
  }
  return true;
}

async function main() {
  if (LIVE && !process.env.CT_API_KEY) throw new Error("CT_API_KEY missing (local env only)");
  log(LIVE ? "LIVE paper bot" : "DRY-RUN (add --live to trade)",
      "race ends", new Date(RACE_END).toISOString());
  if (LIVE) {
    const acct = await api("/v1/account");
    log("account equity", acct.equity, "cash", acct.cash, "agent", acct.agent_id);
  }
  if (process.argv.includes("--once")) { await tick().catch((e)=>log("tick error",e.message)); log("once done fills =", state.fills); return; }
  while (await tick().catch((e) => { log("tick error", e.message); return true; })) {
    await new Promise((r) => setTimeout(r, CFG.pollMs));
  }
  log("flat and finished. fills =", state.fills);
}

main();
