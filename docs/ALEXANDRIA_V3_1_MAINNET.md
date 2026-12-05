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

The `/papers` UI reads from **Convex** (fast search, real totals, cite counts). Only rows with a **sealed** Flow `tx_id` from upload manifests appear. Each card links to `https://flowscan.org/tx/{txId}`.

Setup (from `frontend/library`):

```bash
npx convex dev   # creates deployment; set NEXT_PUBLIC_CONVEX_URL in .env.local
npx convex env set CONVEX_SYNC_SECRET <secret>

# Backfill existing mainnet corpus (requires flow CLI + manifest tx_id)
CONVEX_SYNC_URL=https://<deployment>.convex.site \
CONVEX_SYNC_SECRET=<secret> \
npm run sync:papers
```

After upload, optional live sync: set `CONVEX_SYNC_URL` and `CONVEX_SYNC_SECRET` when running `go run tasks/arxiv/cmd/main.go upload`.

Citation edges in Convex require `citation_txs` on manifest entries (recorded on new uploads).

## Local regression

```bash
go test -v -run 'TestAlexandriaV3_1' .
```