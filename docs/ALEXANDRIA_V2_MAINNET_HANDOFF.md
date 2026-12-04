# AlexandriaV2 ingest fix — mainnet handoff

Ingest fix is merged into [`contracts/AlexandriaV2.cdc`](../contracts/AlexandriaV2.cdc); `flow.json` points at that file.

## Update contract on mainnet

Account: `0x544cb99cda05301a` (`mainnet-Alexandria-II` in `flow.json`).

Use your usual Flow CLI / project update flow (contract name stays **`AlexandriaV2`**). Deployment on this account is compute-sensitive; follow the same care as existing setup transactions (`--compute-limit 9999` per tx).

## Verify arxiv ingestion (one paper first)

From repo root:

```bash
go run tasks/arxiv/cmd/main.go reset --manifest first_batch
go run tasks/arxiv/cmd/main.go upload --manifest first_batch --signer mainnet-Alexandria-II --network mainnet
```

Each paper: one `add_paper` tx, then one `add_citation` tx per manifest citation.

Script checks:

```bash
flow scripts execute scripts/v2/get_document.cdc \
  --args-json '[{"type":"String","value":"1706.03762"}]' \
  --network mainnet

flow scripts execute scripts/v2/get_citation_graph.cdc \
  --args-json '[{"type":"String","value":"1706.03762"},{"type":"UInt8","value":"1"}]' \
  --network mainnet
```

## Overflow regression (local)

```bash
go test -v -run 'TestAlexandriaV2Flow|TestAlexandriaV2ArxivGas' .
```

## What changed

- Documents ingest via `DocumentCatalog.insert` (no per-document `storage.save` / `TitleList` shards).
- Queries use in-catalog indexes (`getDocumentsByType` / `ByAuthor` / `ByKeyword`).
- Citations: metadata on papers; **CitationIndex** updated only via `Admin/add_citation` (Go pipeline does this automatically).