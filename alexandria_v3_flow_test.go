package main

import (
	"testing"

	. "github.com/bjartek/overflow/v2"
	"github.com/stretchr/testify/require"
)

func TestAlexandriaV3Flow(t *testing.T) {
	o, err := OverflowTesting()
	require.NoError(t, err)
	require.NotNil(t, o)

	setupAlexandriaV3(t, o)

	o.Tx("AlexandriaV3/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", "1706.03762"),
		WithArg("title", "Attention Is All You Need"),
		WithArg("authors", []string{"Ashish Vaswani", "Noam Shazeer"}),
		WithArg("summary", "Transformer architecture."),
		WithArg("year", uint16(2017)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"transformers", "nlp"}),
		WithArg("doi", nil),
		WithArg("journal", nil),
		WithArg("arxivId", "1706.03762"),
		WithArg("arxivCategory", "cs.CL"),
		WithArg("citations", []string{}),
		WithArg("version", "v5"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", "1706.03762"),
		WithArg("indexType", "type"),
		WithArg("value", "paper"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", "1706.03762"),
		WithArg("indexType", "author"),
		WithArg("value", "Ashish Vaswani"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3/Admin/add_section",
		WithSigner("account"),
		WithArg("documentId", "1706.03762"),
		WithArg("sectionTitle", "Abstract"),
		WithArg("index", 0),
		WithArg("sectionType", "abstract"),
		WithArg("paragraphs", []string{"We propose the Transformer."}),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3/Admin/add_paragraph",
		WithSigner("account"),
		WithArg("documentId", "1706.03762"),
		WithArg("sectionTitle", "Abstract"),
		WithArg("paragraph", "Attention is all you need."),
		WithMaxGas(9999),
	).AssertSuccess(t)

	requireScriptOK(t, o.Script("v3/get_document", WithArg("id", "1706.03762")))
	requireScriptOK(t, o.Script("v3/get_section",
		WithArg("id", "1706.03762"),
		WithArg("sectionTitle", "Abstract"),
	))
	requireScriptOK(t, o.Script("v3/get_document_section_titles", WithArg("id", "1706.03762")))
	requireScriptOK(t, o.Script("v3/get_documents_by_type", WithArg("contentType", "paper")))

	o.Tx("AlexandriaV3/Admin/remove_section",
		WithSigner("account"),
		WithArg("documentId", "1706.03762"),
		WithArg("sectionTitle", "Abstract"),
		WithMaxGas(9999),
	).AssertSuccess(t)

	o.Tx("AlexandriaV3/Admin/remove_document",
		WithSigner("account"),
		WithArg("documentId", "1706.03762"),
		WithMaxGas(9999),
	).AssertSuccess(t)
}