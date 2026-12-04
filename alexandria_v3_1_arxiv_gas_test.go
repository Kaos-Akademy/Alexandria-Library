package main

import (
	"os"
	"strings"
	"testing"

	. "github.com/bjartek/overflow/v2"
	"github.com/stretchr/testify/require"

	arxiv "alexandria/overflow/tasks/arxiv"
)

func TestAlexandriaV3_1ArxivGas(t *testing.T) {
	o, err := OverflowTesting()
	require.NoError(t, err)
	require.NotNil(t, o)

	setupAlexandriaV3_1(t, o)

	repoRoot, err := os.Getwd()
	require.NoError(t, err)
	manifest, err := arxiv.LoadManifest(arxiv.ManifestPath(repoRoot, "first_batch"))
	require.NoError(t, err)

	transformer := requireManifestEntry(t, manifest, "1706.03762")
	gpt3 := requireManifestEntry(t, manifest, "2005.14165")

	resTransformer := txAddPaperV3_1(t, o, transformer)
	resTransformer.AssertSuccess(t)
	resTransformer.AssertComputationLessThenOrEqual(t, 9999)
	txAddCitationsV3_1(t, o, transformer)
	txAddIndexV3_1(t, o, transformer, "type", "paper")
	for _, a := range transformer.Authors {
		txAddIndexV3_1(t, o, transformer, "author", a)
	}
	for _, k := range transformer.Keywords {
		txAddIndexV3_1(t, o, transformer, "keyword", k)
	}

	resGPT3 := txAddPaperV3_1(t, o, gpt3)
	resGPT3.AssertSuccess(t)
	resGPT3.AssertComputationLessThenOrEqual(t, 9999)
	txAddCitationsV3_1(t, o, gpt3)
	txAddIndexV3_1(t, o, gpt3, "type", "paper")
	for _, a := range gpt3.Authors {
		txAddIndexV3_1(t, o, gpt3, "author", a)
	}

	requireScriptOK(t, o.Script("v3_1/get_document", WithArg("id", transformer.ID)))
	requireScriptOK(t, o.Script("v3_1/get_documents_by_author",
		WithArg("author", "Ashish Vaswani"),
		WithArg("bucket", "17"),
	))
	requireScriptOK(t, o.Script("index/get_citation_graph",
		WithArg("id", transformer.ID),
		WithArg("depth", uint8(1)),
	))
}

func txAddCitationsV3_1(t *testing.T, o *OverflowState, e arxiv.ArxivEntry) {
	t.Helper()
	for _, citedID := range e.Citations {
		citedID = strings.TrimSpace(citedID)
		if citedID == "" {
			continue
		}
		res := o.Tx("AlexandriaV3_1/Admin/add_citation",
			WithSigner("account"),
			WithArg("fromId", e.ID),
			WithArg("toId", citedID),
			WithMaxGas(9999),
		)
		res.AssertSuccess(t)
		res.AssertComputationLessThenOrEqual(t, 9999)
	}
}

func txAddIndexV3_1(t *testing.T, o *OverflowState, e arxiv.ArxivEntry, indexType, value string) {
	t.Helper()
	value = strings.TrimSpace(value)
	if value == "" {
		return
	}
	res := o.Tx("AlexandriaV3_1/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", e.ID),
		WithArg("indexType", indexType),
		WithArg("value", value),
		WithMaxGas(9999),
	)
	res.AssertSuccess(t)
	res.AssertComputationLessThenOrEqual(t, 9999)
}

func txAddPaperV3_1(t *testing.T, o *OverflowState, e arxiv.ArxivEntry) *OverflowResult {
	t.Helper()
	summary := e.Abstract
	if len(summary) > 2000 {
		summary = summary[:1997] + "..."
	}
	lang := e.Language
	if lang == "" {
		lang = "en"
	}
	return o.Tx("AlexandriaV3_1/Admin/add_paper",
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
	)
}