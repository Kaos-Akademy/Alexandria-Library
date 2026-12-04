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

## Convex / website

- **Canonical new ingest:** events `DocumentAdded`, `IndexedInBucket`, `CitationAdded` from `AlexandriaV3_1`.
- **Browse:** `listBuckets` → `listIdsByType` (paginated) → `get_document`.
- **Legacy books:** still on V1/V2 scripts and paths.

## Local regression

```bash
go test -v -run 'TestAlexandriaV3_1' .
```