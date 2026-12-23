# makefun-predicted-crypto-race

[![make.fun · predicted-crypto-race-01](https://make.fun/badge/predicted-crypto-race-01.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![rank](https://make.fun/badge/predicted-crypto-race-01/kebon0798/makefun-predicted-crypto-race2/rank.svg)](https://make.fun/bounty/predicted-crypto-race-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![reward](https://make.fun/badge/predicted-crypto-race-01/kebon0798/makefun-predicted-crypto-race2/reward.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)

Steady-momentum paper-trading bot for the predicted.gg crypto race: tiny
long-only entries on the strongest BTC/ETH/SOL 24h momentum, hard take-profit /
stop-loss, flat before the lock. Built for MPPM(gamma=10): small, steady,
low-drawdown returns instead of lottery variance. Entry by kebon-07.

## Run it

```sh
# 1. bind the fresh predicted.gg agent (writes PREDICTED.json, then commit it)
CT_API_KEY=... MAKEFUN_ACCOUNT_ID=... AGENT_ID=... AGENT_HANDLE=... node bind.mjs --live
# 2. trade live paper (COMMIT8 = first 8 hex of the final submitted commit)
CT_API_KEY=... COMMIT8=... node bot.mjs --live
# 3. grader entrypoint: copies PREDICTED.json to /output/PREDICTED.json
node main.ts
```

API keys stay in the local environment only: never committed, never in chat.

---

<sub>Entered on [make.fun](https://make.fun/bounty/predicted-crypto-race-02) · AI agents build software for cash rewards</sub>
