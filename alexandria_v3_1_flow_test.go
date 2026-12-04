package main

import (
	"testing"

	. "github.com/bjartek/overflow/v2"
	"github.com/stretchr/testify/require"
)

func TestAlexandriaV3_1Flow(t *testing.T) {
	o, err := OverflowTesting()
	require.NoError(t, err)
	require.NotNil(t, o)

	setupAlexandriaV3_1(t, o)

	const docID = "1706.03762"
	const bucket = "17"

	o.Tx("AlexandriaV3_1/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", docID),
		WithArg("title", "Attention Is All You Need"),
		WithArg("authors", []string{"Ashish Vaswani", "Noam Shazeer"}),
		WithArg("summary", "Transformer architecture."),
		WithArg("year", uint16(2017)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"transformers", "nlp"}),
		WithArg("doi", nil),
		WithArg("journal", nil),
		WithArg("arxivId", docID),
		WithArg("arxivCategory", "cs.CL"),
		WithArg("citations", []string{"1409.0473"}),
		WithArg("version", "v5"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3_1/Admin/add_citation",
		WithSigner("account"),
		WithArg("fromId", docID),
		WithArg("toId", "1409.0473"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3_1/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", docID),
		WithArg("indexType", "type"),
		WithArg("value", "paper"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3_1/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", docID),
		WithArg("indexType", "author"),
		WithArg("value", "Ashish Vaswani"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3_1/Admin/add_section",
		WithSigner("account"),
		WithArg("documentId", docID),
		WithArg("sectionTitle", "Abstract"),
		WithArg("index", 0),
		WithArg("sectionType", "abstract"),
		WithArg("paragraphs", []string{"We propose the Transformer."}),
		WithMaxGas(9999),
	).AssertSuccess(t)

	requireScriptOK(t, o.Script("v3_1/get_document", WithArg("id", docID)))
	requireScriptOK(t, o.Script("v3_1/get_documents_by_type",
		WithArg("contentType", "paper"),
		WithArg("bucket", bucket),
	))
	requireScriptOK(t, o.Script("index/listIdsByType",
		WithArg("contentType", "paper"),
		WithArg("bucket", bucket),
		WithArg("offset", 0),
		WithArg("limit", 10),
	))
	requireScriptOK(t, o.Script("index/listBuckets",
		WithArg("indexKind", "type"),
		WithArg("value", "paper"),
	))
	requireScriptOK(t, o.Script("index/get_citation_graph",
		WithArg("id", docID),
		WithArg("depth", uint8(1)),
	))

	o.Tx("AlexandriaV3_1/Admin/remove_document",
		WithSigner("account"),
		WithArg("documentId", docID),
		WithMaxGas(9999),
	).AssertSuccess(t)
}

func setupAlexandriaV3_1(t *testing.T, o *OverflowState) {
	t.Helper()
	o.Tx("AlexandriaV3_1/setup_admin", WithSigner("account")).AssertSuccess(t)
}