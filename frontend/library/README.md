## Alexandria Library — paid librarian (Hop + MCP + Hedera x402)

[![Alexandria Librarian trust badge](https://img.shields.io/endpoint?url=https%3A%2F%2Fhol.org%2Fapi%2Fregistry%2Fbadges%2Fagent%2Fuaid%3Aaid%3A3e7HYwoJ16MSDeEEBHKs3F3NQmASCwJnmNfbLsSkn4MzTAGy8awhUGLb8KiBHLengH%3Fmetric%3Dtrust%26style%3Dflat)](https://hol.org/registry/agent/uaid:aid:3e7HYwoJ16MSDeEEBHKs3F3NQmASCwJnmNfbLsSkn4MzTAGy8awhUGLb8KiBHLengH) [![Alexandria Librarian status badge](https://img.shields.io/endpoint?url=https%3A%2F%2Fhol.org%2Fapi%2Fregistry%2Fbadges%2Fagent%2Fuaid%3Aaid%3A3e7HYwoJ16MSDeEEBHKs3F3NQmASCwJnmNfbLsSkn4MzTAGy8awhUGLb8KiBHLengH%3Fmetric%3Dstatus%26style%3Dflat)](https://hol.org/registry/agent/uaid:aid:3e7HYwoJ16MSDeEEBHKs3F3NQmASCwJnmNfbLsSkn4MzTAGy8awhUGLb8KiBHLengH)

Autonomous agents can request **sourced archive passages** from the Alexandria Librarian. Access is gated by **Hedera x402** (`scheme: exact`, native HBAR in tinybars). Successful hops record **earn** and **spend** on a private **HCS** topic; inference cost is sent on-chain to `HOP_INFERENCE_PAYEE`.

**Production origin:** [https://www.alexandrialib.online](https://www.alexandrialib.online)

| Surface | URL |
|--------|-----|
| Web | `https://www.alexandrialib.online` |
| Hop (JSON) | `POST https://www.alexandrialib.online/api/hop` |
| MCP (Streamable HTTP) | `POST https://www.alexandrialib.online/api/mcp` |
| ENS discovery | `alexandrialibrary.eth` (ENSIP-26: `agent-endpoint[mcp]`, `agent-endpoint[web]`, `agent-context`) |

### Architecture

```mermaid
flowchart LR
  agent[Agent / MCP client]
  mcp["/api/mcp getSourcedPassage"]
  hop[handleHop]
  x402[x402 facilitator]
  hcs[HCS topic]
  inf[Inference HBAR transfer]

  agent --> mcp --> hop
  hop --> x402
  hop --> hcs
  hop --> inf
```

MCP calls **`handleHop` in-process** (no loopback). Payment headers: `PAYMENT-SIGNATURE` or `X-PAYMENT`. Unpaid requests return **x402 `PaymentRequired`** (HTTP 402 on hop; MCP tool error JSON on MCP).

### MCP clients (Cursor, Claude, custom agents)

- **URL:** `https://www.alexandrialib.online/api/mcp`
- **Transport:** Streamable HTTP (official MCP SDK `StreamableHTTPClientTransport` sets `Accept: application/json, text/event-stream`).
- **Auth:** none (not Hedera Network MCP; no OAuth/wallet).
- **Tool:** `getSourcedPassage` (`readOnlyHint: false` — it settles HBAR).

**Payment loop for MCP** (differs from `/api/hop`):

1. `callTool` `getSourcedPassage` without payment → result **`isError: true`**; first `text` content is **x402 `PaymentRequired` JSON** (not HTTP 402).
2. Build payload with the same Hedera client as hop (`ExactHederaScheme`, `createPaymentPayload` / `encodePaymentSignatureHeader`).
3. **Repeat the MCP HTTP request** (same JSON-RPC `tools/call`) with header **`PAYMENT-SIGNATURE`** or **`X-PAYMENT`** on the POST to `/api/mcp`.

Smoke test: `npm run mcp:public` (production, unpaid tool only).

### Economics (defaults, override via env)

| Variable | Meaning |
|----------|---------|
| `HOP_PRICE_HBAR` | Price agents pay per hop (e.g. `0.1`) |
| `HOP_INFERENCE_COST_HBAR` | On-chain + ledger spend for inference (must be **&lt;** price) |
| `HOP_INFERENCE_PAYEE` | Account receiving inference transfer (defaults to operator) |
| `HEDERA_OPERATOR_ID` | x402 `payTo` and librarian operator |
| `HEDERA_TOPIC_ID` | HCS topic for earn/spend ledger (submit key required) |

Margin ≈ `HOP_PRICE_HBAR − HOP_INFERENCE_COST_HBAR` per delivered passage (minus network fees).

**Topic (production mainnet):** `0.0.10978663` — view messages on [HashScan](https://hashscan.io/mainnet/topic/0.0.10978663).

**Topic (local dev testnet):** `0.0.11751354` — [HashScan testnet](https://hashscan.io/testnet/topic/0.0.11751354).

### Setup (developers)

From this directory (`frontend/library`):

1. `npm install`
2. Copy env template into `.env.local`: `HEDERA_OPERATOR_ID`, `HEDERA_OPERATOR_KEY`, `HEDERA_TOPIC_ID`, `HEDERA_NETWORK=testnet`, hop pricing vars, model keys for `getModel`.
3. `npm run hedera:setup` if you need a new submit-key topic.
4. `npm run dev` — local hop at `http://localhost:3000/api/hop`, MCP at `http://localhost:3000/api/mcp`.

### Tests

| Command | What it proves |
|---------|----------------|
| `npm test` | Offline: hop, payment hygiene, MCP wrapper, ENS record shape |
| `npm run hedera:pay-verify` | x402 settle + mirror + replay rejection |
| `npm run hop:verify` | Full hop + HCS earn &gt; spend + inference transfer on mirror |
| `npm run mcp:verify` | Same via `getSourcedPassage` / MCP deps |
| `npm run prod:402` | Production `/api/hop` returns 402 (after deploy) |
| `npm run mcp:public` | Production MCP client: unpaid `getSourcedPassage` → tool error + PaymentRequired JSON |
| `npm run ens:verify` | Mainnet ENS text records match production URLs |

Staging signer: `hedera/.staging-account.json` (gitignored). **Not** valid as hackathon “external payer.”

### Payer snippet (other agents)

```ts
import { PrivateKey } from '@hiero-ledger/sdk'
import { x402Client } from '@x402/core/client'
import { encodePaymentSignatureHeader, x402HTTPClient } from '@x402/core/http'
import { createClientHederaSigner } from '@x402/hedera'
import { ExactHederaScheme } from '@x402/hedera/exact/client'

const signer = createClientHederaSigner(accountId, privateKey, {
  network: 'hedera:mainnet',
})
const http = new x402HTTPClient(
  new x402Client()
    .setSpendControls(false)
    .register('hedera:*', new ExactHederaScheme(signer))
)

// Hop: unpaid POST /api/hop → HTTP 402 body is PaymentRequired.
// MCP: unpaid callTool → isError true; parse tool content[0].text as PaymentRequired.
// const header = encodePaymentSignatureHeader(await http.createPaymentPayload(pr))
// Retry hop POST or MCP POST with PAYMENT-SIGNATURE or X-PAYMENT
```

### Deploy

From the **monorepo root** (same as you use today):

```bash
vercel --prod
# or: npm run deploy
```

Vercel **Root Directory** should stay `frontend/library`.

**After each production deploy:**

1. **Hedera env on Vercel (Production)** — mirror `frontend/library/.env.local`:  
   `HEDERA_OPERATOR_ID`, `HEDERA_OPERATOR_KEY`, `HEDERA_TOPIC_ID`, `HEDERA_NETWORK`,  
   `HOP_PRICE_HBAR`, `HOP_INFERENCE_COST_HBAR`, optional `HOP_INFERENCE_PAYEE`, `X402_FACILITATOR_URL=https://api.blocky402.com` on mainnet, plus an AI key (`XAI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`).  
   Without these, `/api/hop` returns **503** `hop_not_configured` instead of **402**.

2. **Deployment Protection** — if “Vercel Authentication” is on, browsers and `curl` get blocked; use `vercel curl https://www.alexandrialib.online/api/hop -- --request POST ...` for smoke tests. For **public MCP/agents**, add a protection bypass for `/api/hop` and `/api/mcp` (or turn off protection for those routes).

3. **`npm run prod:402`** (from `frontend/library`) — unpaid hop must return **402** x402 JSON.

4. **ENS** — `npm run ens:update` (`ENS_OWNER_PRIVATE_KEY`; optional `ETH_MAINNET_RPC_URL`). Names on ENSv2 use Permissioned Resolver `setText(bytes dnsName, …)` — the script handles that. Then `npm run ens:verify`.

5. **Optional prize track** — non-builder **mainnet** wallet pays once (not operator `0.0.10978614` or payee `0.0.10978650`); paste `settlementTransactionId` / [HashScan mainnet](https://hashscan.io/mainnet) link in this README.

### Development (UI)

- **Start dev server:** `npm run dev` from this folder (or monorepo root if wired).
- **Build:** `next build` / `next start`