package main

import (
	"os"
	"strings"
	"testing"

	. "github.com/bjartek/overflow/v2"
	"github.com/stretchr/testify/require"

	arxiv "alexandria/overflow/tasks/arxiv"
)

// TestAlexandriaV2ArxivGas meters add_paper under Flow's 9,999 CU transaction cap using
// realistic payloads from tasks/arxiv/manifests/first_batch.json.
//
// Mainnet vs Overflow (emulator):
//   - On mainnet account 0x544cb99cda05301a, first_batch uploads failed with computation
//     limit exceeded (used ~12,722–12,758, limit 9,999). See tasks/arxiv/manifests/first_batch.json.
//   - contracts/AlexandriaV2.cdc notes that this account's storage tree (14k+ V1 books) makes
//     each storage.save ~9,899 CU; setup is split across three transactions (lines ~1145–1149).
//
// Overflow starts from a fresh deploy account with a shallow atree, so the same add_paper tx
// typically succeeds at WithMaxGas(9999) with much lower ComputationUsed. A passing test here
// does NOT prove mainnet ingestion works — only that the tx shape is valid and stays under the
// cap on a fresh account.
//
// Run: go test -v -run TestAlexandriaV2ArxivGas .
func TestAlexandriaV2ArxivGas(t *testing.T) {
	o, err := OverflowTesting()
	require.NoError(t, err)
	require.NotNil(t, o)

	setupAlexandriaV2(t, o)

	repoRoot, err := os.Getwd()
	require.NoError(t, err)
	manifest, err := arxiv.LoadManifest(arxiv.ManifestPath(repoRoot, "first_batch"))
	require.NoError(t, err)

	transformer := requireManifestEntry(t, manifest, "1706.03762")
	gpt3 := requireManifestEntry(t, manifest, "2005.14165")

	resTransformer := txAddPaperFromManifest(t, o, transformer)
	resTransformer.AssertSuccess(t)
	t.Logf("1706.03762 add_paper: ComputationUsed=%d", resTransformer.ComputationUsed)
	resTransformer.AssertComputationLessThenOrEqual(t, 9999)
	txAddToIndexFromManifest(t, o, transformer)
	txAddCitationsFromManifest(t, o, transformer)

	resGPT3 := txAddPaperFromManifest(t, o, gpt3)
	resGPT3.AssertSuccess(t)
	t.Logf("2005.14165 add_paper (%d authors): ComputationUsed=%d",
		len(gpt3.Authors), resGPT3.ComputationUsed)
	resGPT3.AssertComputationLessThenOrEqual(t, 9999)
	txAddToIndexFromManifest(t, o, gpt3)
	txAddCitationsFromManifest(t, o, gpt3)

	requireScriptOK(t, o.Script("v2/get_document", WithArg("id", transformer.ID)))
	requireScriptOK(t, o.Script("v2/get_document", WithArg("id", gpt3.ID)))
	requireScriptOK(t, o.Script("v2/get_documents_by_author_bucketed",
		WithArg("author", "Ashish Vaswani"),
		WithArg("bucket", "17"),
	))
	requireScriptOK(t, o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "transformers"),
		WithArg("bucket", "17"),
	))
	requireScriptOK(t, o.Script("v2/get_citation_graph",
		WithArg("id", transformer.ID),
		WithArg("depth", uint8(1)),
	))
	requireScriptOK(t, o.Script("v2/get_citation_graph",
		WithArg("id", gpt3.ID),
		WithArg("depth", uint8(1)),
	))
}

func setupAlexandriaV2(t *testing.T, o *OverflowState) {
	t.Helper()
	o.Tx("AlexandriaV2/setup_admin", WithSigner("account")).AssertSuccess(t)
	o.Tx("AlexandriaV2/setup_catalog", WithSigner("account")).AssertSuccess(t)
	o.Tx("AlexandriaV2/setup_citation_index", WithSigner("account")).AssertSuccess(t)
}

func requireManifestEntry(t *testing.T, m *arxiv.ArxivManifest, id string) arxiv.ArxivEntry {
	t.Helper()
	for _, e := range m.Entries {
		if e.ID == id {
			require.NotEmpty(t, e.Title, "manifest entry %s missing title", id)
			require.NotEmpty(t, e.Abstract, "manifest entry %s missing abstract", id)
			return e
		}
	}
	t.Fatalf("manifest entry %q not found in first_batch", id)
	return arxiv.ArxivEntry{}
}

func requireScriptOK(t *testing.T, sr *OverflowScriptResult) {
	t.Helper()
	require.NoError(t, sr.Err)
	sr.Print()
}

func txAddToIndexFromManifest(t *testing.T, o *OverflowState, e arxiv.ArxivEntry) {
	t.Helper()
	indexOne := func(indexType, value string) {
		value = strings.TrimSpace(value)
		if value == "" {
			return
		}
		res := o.Tx("AlexandriaV2/Admin/add_to_index",
			WithSigner("account"),
			WithArg("id", e.ID),
			WithArg("indexType", indexType),
			WithArg("value", value),
			WithMaxGas(9999),
		)
		res.AssertSuccess(t)
		res.AssertComputationLessThenOrEqual(t, 9999)
	}
	indexOne("type", "paper")
	for _, author := range e.Authors {
		indexOne("author", author)
	}
	for _, kw := range e.Keywords {
		indexOne("keyword", kw)
	}
}

func txAddCitationsFromManifest(t *testing.T, o *OverflowState, e arxiv.ArxivEntry) {
	t.Helper()
	for _, citedID := range e.Citations {
		citedID = strings.TrimSpace(citedID)
		if citedID == "" {
			continue
		}
		res := o.Tx("AlexandriaV2/Admin/add_citation",
			WithSigner("account"),
			WithArg("fromId", e.ID),
			WithArg("toId", citedID),
			WithMaxGas(9999),
		)
		res.AssertSuccess(t)
		res.AssertComputationLessThenOrEqual(t, 9999)
	}
}

func txAddPaperFromManifest(t *testing.T, o *OverflowState, e arxiv.ArxivEntry) *OverflowResult {
	t.Helper()

	summary := e.Abstract
	if len(summary) > 2000 {
		summary = summary[:1997] + "..."
	}
	lang := e.Language
	if lang == "" {
		lang = "en"
	}

	return o.Tx("AlexandriaV2/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", e.ID),
		WithArg("title", e.Title),
		WithArg("authors", e.Authors),
		WithArg("summary", summary),
		WithArg("year", yearArg(e.Year)),
		WithArg("language", lang),
		WithArg("keywords", e.Keywords),
		WithArg("doi", optStrArg(e.DOI)),
		WithArg("journal", optStrArg(e.Journal)),
		WithArg("arxivId", e.ID),
		WithArg("arxivCategory", optStrArg(e.ArxivCategory)),
		WithArg("citations", e.Citations),
		WithArg("version", optStrArg(e.Version)),
		WithMaxGas(9999),
		WithPrintOptions(WithFullMeter()),
	)
}

func yearArg(year int) any {
	if year == 0 {
		return nil
	}
	return uint16(year)
}

func optStrArg(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}