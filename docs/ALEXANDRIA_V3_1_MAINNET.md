# AlexandriaV3_1 + AlexandriaIndex — mainnet

Account: **`0x544cb99cda05301a`** (`mainnet-Alexandria-II` in [`flow.json`](../flow.json)).

Legacy **Alexandria** (V1) and **AlexandriaV2** remain unchanged on this account. New corpus uses **`AlexandriaV3_1`** storage paths (`AlexandriaV3_1_*`) and **`AlexandriaIndex`** for paginated discovery (Convex fallback).

## Deploy (add-contract only)

Do **not** `update-contract` on AlexandriaV2.

```bash
flow accounts add-contract ./contracts/AlexandriaV3_1.cdc \
  --network mainnet --signer mainnet-Alexandria-II -y

flow accounts add-contract ./contracts/AlexandriaIndex.cdc \
  --network mainnet --signer mainnet-Alexandria-II -y
```

## Setup admin

One storage write on a deep account — use max compute:

```bash
flow transactions send transactions/AlexandriaV3_1/setup_admin.cdc \
  --network mainnet --signer mainnet-Alexandria-II -y \
  --compute-limit 9999
```

## Ingest (arxiv pipeline)

Per paper: `add_paper` → `add_citation` (each edge) → `add_to_index` (type `paper`, each author, each keyword). All txs use 9,999 CU via the Go sender.

**Probe one paper:**

```bash
# Set only 1706.03762 to status "ready" in tasks/arxiv/manifests/first_batch.json
go run tasks/arxiv/cmd/main.go upload \
  --manifest first_batch \
  --network mainnet \
  --signer mainnet-Alexandria-II \
  --contract AlexandriaV3_1
```

**Full batch** (after probe CU ≤ 9,999 on every tx type):

```bash
go run tasks/arxiv/cmd/main.go reset --manifest first_batch
go run tasks/arxiv/cmd/main.go upload \
  --manifest first_batch \
  --network mainnet \
  --signer mainnet-Alexandria-II \
  --contract AlexandriaV3_1
```

`reset` sets `failed` → `ready` and clears errors. `status=uploaded` reflects the last successful upload (any network); reset before a mainnet-only run if needed.

## Public-domain DeFi strategy books (full text)

Ten copyright-safe market texts live in [`tasks/gutenberg/manifests/pd_defi_strategy.json`](tasks/gutenberg/manifests/pd_defi_strategy.json). Full text goes to **AlexandriaV2** on `0x544cb99cda05301a` (`mainnet-Alexandria-II`): `add_document` (metadata only), then `add_to_index`, then `add_section_name` + `add_section` per chunk. That is the contract deployed on this account. Do not use V1 `Admin/add_book` on Prime-librarian (`0xfed1adffd14ea9d0`). `AlexandriaV3_1` is not deployed on this mainnet account.

```bash
go run ./cmd/gutenberg pipeline-manifest \
  -manifest tasks/gutenberg/manifests/pd_defi_strategy.json -fetch

go run ./cmd/gutenberg upload-v3 \
  -manifest tasks/gutenberg/manifests/pd_defi_strategy.json \
  -network mainnet -signer mainnet-Alexandria-II
```

Read back: `flow scripts execute scripts/v2/get_document.cdc -n mainnet --args-json '[{"type":"String","value":"pd-990002"}]'`.

## Strategy sources (q-fin papers + Gutendex books)

Curated ingest for trading-strategy RAG: arXiv `q-fin.*` papers and public-domain market books on Alexandria-II. On-chain keyword **`strategy-source`** groups both; the website `/papers` catalog has a **strategy-source** chip.

**Deploy check:** `flow accounts get 0x544cb99cda05301a -n mainnet` must list `AlexandriaV3_1` and `AlexandriaIndex` before using `--contract AlexandriaV3_1` (see deploy steps above). Until then, the CLI can target **`--contract AlexandriaV2`** for metadata ingest; keyword browse needs `AlexandriaIndex` or the UI’s Convex index.

Keywords on q-fin papers include `q-fin` (parent category chip), `strategy-source`, and a family tag (`trading`, `portfolio`, `statistical-finance`, `computational-finance`). Books use `add_document` with `contentType: book` (metadata + summary only; full text stays on the legacy Gutenberg pipeline).

```bash
go run tasks/arxiv/cmd/main.go seed --manifest strategy_sources --limit 15
go run tasks/arxiv/cmd/main.go fetch --manifest strategy_sources --max-citations 20
go run tasks/arxiv/cmd/main.go upload \
  --manifest strategy_sources \
  --network mainnet \
  --signer mainnet-Alexandria-II \
  --contract AlexandriaV3_1

go run tasks/arxiv/cmd/main.go seed-books --manifest strategy_books --limit 8
go run tasks/arxiv/cmd/main.go upload-books \
  --manifest strategy_books \
  --network mainnet \
  --signer mainnet-Alexandria-II \
  --contract AlexandriaV3_1
```

After upload, list by keyword:

```bash
flow scripts execute scripts/index/listBuckets.cdc -n mainnet \
  --args-json '[{"type":"String","value":"keyword"},{"type":"String","value":"strategy-source"}]'
```

## Read scripts

Document by id:

```bash
flow scripts execute scripts/v3_1/get_document.cdc -n mainnet \
  --args-json '[{"type":"String","value":"1706.03762"}]'
```

Bucket for `1706.03762` is **`17`** (first two chars of sanitized id). List ids in that bucket:

```bash
flow scripts execute scripts/index/listIdsByType.cdc -n mainnet \
  --args-json '[{"type":"String","value":"paper"},{"type":"String","value":"17"},{"type":"Int","value":"0"},{"type":"Int","value":"10"}]'

flow scripts execute scripts/index/listBuckets.cdc -n mainnet \
  --args-json '[{"type":"String","value":"type"},{"type":"String","value":"paper"}]'
```

## Convex / website (papers catalog)

The `/papers` UI reads from **Convex** (fast search, real totals, cite counts). The catalog is kept aligned with the **AlexandriaV2 type index** on mainnet: every `paper` and `book` id in that index should appear in Convex when the manifest has a **sealed** Flow `tx_id`. Manifests are the tx ledger (the chain stores document metadata, not ingest tx ids). Rows include arXiv/strategy manifests under `tasks/arxiv/manifests/` and the ten public-domain DeFi strategy books in [`tasks/gutenberg/manifests/pd_defi_strategy.json`](tasks/gutenberg/manifests/pd_defi_strategy.json) (`pd-*` ids, `contentType: book`). Each card links to `https://flowscan.org/tx/{txId}`.

**Sync is required** after uploads; on-chain metadata alone does not update the website index.

Setup (from `frontend/library`):

```bash
npx convex dev   # or deploy prod; set NEXT_PUBLIC_CONVEX_URL in .env.local
npx convex env set CONVEX_SYNC_SECRET <secret>
npx convex deploy
```

In `.env.local` (see `.env.local.example`):

- `NEXT_PUBLIC_CONVEX_URL` — `https://<deployment>.convex.cloud` (Vercel **Production** uses **prod** Convex, e.g. `happy-otter-123`; local `npx convex dev` often points at a **dev** deployment — they are different databases.)
- `CONVEX_SYNC_SECRET` — same as `npx convex env get CONVEX_SYNC_SECRET` on the **target** deployment
- `CONVEX_SYNC_URL` — `https://<deployment>.convex.site` for the deployment you are syncing (**must match prod** when fixing alexandrialib.online; optional if cloud URL is set; ingest derives `.site`)

**Prod backfill** (website still shows an old count after local sync): set `CONVEX_SYNC_URL` to the prod `.convex.site` host from Vercel’s `NEXT_PUBLIC_CONVEX_URL`, ensure HTTP routes exist on prod (`POST /sync/ingest` returns 401/503, not 404 — run `npx convex deploy` with the prod deploy key if needed), then `npm run sync:papers`. One-off data copy: `npx convex export --path dev.zip` from dev, then `npx convex import dev.zip --replace-all -y --prod`.

Backfill after upload (loads `.env.local`, syncs arXiv manifests plus `pd_defi_strategy.json` for rows with `status=uploaded` and `tx_id`, scans the V2 `paper` + `book` indexes for reconcile):

```bash
cd frontend/library && npm run sync:papers
```

Or from repo root (same env file):

```bash
go run tasks/arxiv/cmd/main.go sync-convex --manifest all
```

Live sync on upload: `go run tasks/arxiv/cmd/main.go upload` and `go run ./cmd/gutenberg upload-v3` load `frontend/library/.env.local` and POST each sealed row when `CONVEX_SYNC_URL` and `CONVEX_SYNC_SECRET` are set.

Backfill reads on-chain metadata via `scripts/v2/get_document.cdc`, then `scripts/v3_1/get_document.cdc`; when a chain read succeeds, both the Convex row and `chainDocument` use chain fields (avoids manifest vs chain summary mismatches). Falls back to manifest fields when the script returns nil but the tx is sealed. On-chain ids without a manifest `tx_id` are logged and skipped.

Citation edges in Convex require `citation_txs` on manifest entries (recorded on new uploads).

### Bulk strategy upload (mainnet today)

Until `AlexandriaV3_1` is deployed on `0x544cb99cda05301a`, use **AlexandriaV2**:

```bash
go run tasks/arxiv/cmd/main.go reset --manifest strategy_sources
go run tasks/arxiv/cmd/main.go upload --manifest strategy_sources \
  --network mainnet --signer mainnet-Alexandria-II --contract AlexandriaV2
cd frontend/library && npm run sync:papers
```

If prod shows ~27 works but manifests list many more `uploaded`+`tx_id`, the gap is missing upload or sync — not a UI cache bug.

### Sync drift failsafe

Each full sync posts a **reconcile** payload to Convex (`catalogSyncHealth` table). The `/papers` UI shows an amber banner when `healthy` is false (sealed manifest rows missing from Convex or manifest rows not present in the on-chain V2 `paper` + `book` index).

- `npm run sync:papers` exits **1** when reconcile reports unhealthy.
- `go run tasks/arxiv/cmd/main.go sync-convex --manifest all` does the same (arxiv manifests only; use `npm run sync:papers` for `pd-*` books).

A daily GitHub Action (`.github/workflows/convex-catalog-sync.yml`) runs `npm run sync:papers` with repository secrets `CONVEX_SYNC_URL` and `CONVEX_SYNC_SECRET` (same values as local `.env.local`). It fails the workflow when reconcile is unhealthy.

Query drift from the app: Convex query `papers.catalogSyncStatus`.

## Local regression

```bash
go test -v -run 'TestAlexandriaV3_1' .
```