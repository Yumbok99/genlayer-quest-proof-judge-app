# Quest Proof Judge — app

A static single-page app for the **Quest Proof Judge** GenLayer Intelligent
Contract: register a quest with plain-language criteria and a public evidence
URL, then let GenLayer validators fetch the page, judge it with an LLM, and
store the verdict on-chain.

- **Contract (Studionet, chain 61999):**
  [`0x3be19267De7ec4DDD426AC0B43499019f4800588`](https://explorer-studio.genlayer.com/address/0x3be19267De7ec4DDD426AC0B43499019f4800588)
- **Contract source:** https://github.com/Yumbok99/genlayer-quest-proof-judge
- **Demo:** [PLACEHOLDER — GitHub Pages URL after publishing]

## What the app does

- **The docket** — live quest list read straight from the contract
  (`quest_count`, `list_quests`) with the official
  [`genlayer-js`](https://docs.genlayer.com/api-references/genlayer-js) SDK.
  No wallet needed to read; empty state is shown honestly when 0 quests exist.
- **Quest record** — full detail and verdict via `get_quest`, including
  confidence, reasoning, timestamps and judge count.
- **File a quest** — `submit_quest(title, criteria, evidence_url)` from a
  browser wallet switched to GenLayer Studionet (free test GEN, never mainnet).
- **Call the judge** — `judge(quest_id)`; only the filing wallet (or contract
  owner) can trigger it, so a third party cannot overwrite a verdict after the
  evidence page changes. Validators fetch the evidence
  (`gl.nondet.web.render`), judge it with an LLM (`gl.nondet.exec_prompt`),
  and consensus requires the same verdict
  (`completed` / `not_completed` / `inconclusive`) with confidence within
  25 points (custom Equivalence Principle, `gl.vm.run_nondet_unsafe`).

## Run locally

No build step. Serve the folder with any static server:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Reads work immediately. Writes need a browser wallet (e.g. MetaMask); the app
adds/switches it to Studionet (RPC `https://studio.genlayer.com/api`) and uses
free test GEN only.

## Tech notes

- `index.html` + `style.css` + `app.js` (ES module), hostable as-is on
  GitHub Pages.
- `genlayer-js@2.2.1` is loaded from the esm.sh CDN; the read client is
  created with the `studionet` chain and no account, the write client with the
  connected wallet address plus `client.connect("studionet")` to switch
  networks — the two-client pattern from the official SDK docs.
- Studionet RPC occasionally drops a read; idempotent reads retry with
  backoff. Writes wait for `FINALIZED` receipts before refreshing state.

## Honest limitations

Public evidence pages only (login walls judge as inconclusive), LLM judgment
is probabilistic, and identity is only as strong as what the criteria state.
Studionet is a testnet: verdicts here carry no real-world value.
