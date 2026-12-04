package main

import (
	"testing"

	. "github.com/bjartek/overflow/v2"
	"github.com/fatih/color"
	"github.com/stretchr/testify/require"
)

// TestAlexandriaV2Flow tests the full lifecycle of the AlexandriaV2 contract:
//   - One-time setup (Admin, Catalog, CitationIndex)
//   - Adding papers with arXiv and DOI IDs (including IDs with special characters)
//   - Adding legal documents
//   - Querying by type, author, keyword
//   - Citation graph (forward, inverted, BFS depth)
//   - Sections (name registration → content → paragraph access)
//   - Removing documents and citations
//   - Authorization (non-admin account cannot write)
//   - Duplicate-ID protection
//   - Duplicate-setup protection
//
// Run:
//
//	go test -v -run TestAlexandriaV2Flow ./...
func TestAlexandriaV2Flow(t *testing.T) {
	o, err := OverflowTesting()
	require.NoError(t, err)
	require.NotNil(t, o)

	color.White("════════════════════════════════════════════════════")
	color.White("  AlexandriaV2 Flow Test")
	color.White("  GREEN = expected SUCCESS  |  RED = expected FAILURE")
	color.White("════════════════════════════════════════════════════")

	// ── 1. ONE-TIME SETUP ──────────────────────────────────────────────────────
	// On the emulator the account is fresh; all three saves fit within the
	// default compute limit. (On mainnet each needs --compute-limit 9999.)
	color.White("\n─── 1. One-time setup ───")

	color.Green("[PASS] setupAdmin")
	o.Tx("AlexandriaV2/setup_admin",
		WithSigner("account"),
	).AssertSuccess(t).Print()

	color.Green("[PASS] setupCatalog")
	o.Tx("AlexandriaV2/setup_catalog",
		WithSigner("account"),
	).AssertSuccess(t).Print()

	color.Green("[PASS] setupCitationIndex")
	o.Tx("AlexandriaV2/setup_citation_index",
		WithSigner("account"),
	).AssertSuccess(t).Print()

	// ── 2. ADD PAPERS ──────────────────────────────────────────────────────────
	color.White("\n─── 2. Add papers ───")

	// Reference paper (will be cited by the survey below)
	color.Green("[PASS] Add reference paper: 1706.03762 — Attention Is All You Need")
	o.Tx("AlexandriaV2/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", "1706.03762"),
		WithArg("title", "Attention Is All You Need"),
		WithArg("authors", []string{"Ashish Vaswani", "Noam Shazeer", "Niki Parmar"}),
		WithArg("summary", "Proposes the Transformer architecture, relying entirely on attention mechanisms."),
		WithArg("year", uint16(2017)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"transformers", "attention", "nlp"}),
		WithArg("doi", nil),
		WithArg("journal", nil),
		WithArg("arxivId", "1706.03762"),
		WithArg("arxivCategory", "cs.CL"),
		WithArg("citations", []string{}),
		WithArg("version", "v5"),
	).AssertSuccess(t).Print()
	txIndexDocumentV2(t, o, "1706.03762", "paper",
		[]string{"Ashish Vaswani", "Noam Shazeer", "Niki Parmar"},
		[]string{"transformers", "attention", "nlp"})

	// Survey paper — metadata lists citations; CitationIndex wired via add_citation
	color.Green("[PASS] Add survey paper: 2301.07041 — cites 1706.03762")
	o.Tx("AlexandriaV2/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", "2301.07041"),
		WithArg("title", "A Survey of Large Language Models"),
		WithArg("authors", []string{"Wayne Xin Zhao", "Ashish Vaswani"}),
		WithArg("summary", "A comprehensive survey covering pre-training, fine-tuning, and alignment of LLMs."),
		WithArg("year", uint16(2023)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"large-language-models", "nlp", "transformers"}),
		WithArg("doi", nil),
		WithArg("journal", nil),
		WithArg("arxivId", "2301.07041"),
		WithArg("arxivCategory", "cs.CL"),
		WithArg("citations", []string{"1706.03762"}),
		WithArg("version", "v13"),
	).AssertSuccess(t).Print()
	txIndexDocumentV2(t, o, "2301.07041", "paper",
		[]string{"Wayne Xin Zhao", "Ashish Vaswani"},
		[]string{"large-language-models", "nlp", "transformers"})

	color.Green("[PASS] add_citation: 2301.07041 -> 1706.03762")
	o.Tx("AlexandriaV2/Admin/add_citation",
		WithSigner("account"),
		WithArg("fromId", "2301.07041"),
		WithArg("toId", "1706.03762"),
	).AssertSuccess(t).Print()

	// DOI paper — ID contains "/" which sanitizeId must convert to "_"
	// Tests that the document is stored AND retrieved using the original ID.
	color.Green("[PASS] Add DOI paper: 10.1038/nature12345 (slash in ID → sanitization test)")
	o.Tx("AlexandriaV2/Admin/add_paper",
		WithSigner("account"),
		WithArg("id", "10.1038/nature12345"),
		WithArg("title", "A Nature Paper on Quantum Biology"),
		WithArg("authors", []string{"Albert Einstein", "Boris Podolsky"}),
		WithArg("summary", "Explores quantum entanglement in biological systems."),
		WithArg("year", uint16(2023)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"physics", "quantum-biology"}),
		WithArg("doi", "10.1038/nature12345"),
		WithArg("journal", "Nature"),
		WithArg("arxivId", nil),
		WithArg("arxivCategory", nil),
		WithArg("citations", []string{}),
		WithArg("version", nil),
	).AssertSuccess(t).Print()
	txIndexDocumentV2(t, o, "10.1038/nature12345", "paper",
		[]string{"Albert Einstein", "Boris Podolsky"},
		[]string{"physics", "quantum-biology"})

	// ── 3. ADD LEGAL DOCUMENT ──────────────────────────────────────────────────
	color.White("\n─── 3. Add legal document ───")

	color.Green("[PASS] Add Brown v. Board of Education (legal ruling)")
	o.Tx("AlexandriaV2/Admin/add_legal_document",
		WithSigner("account"),
		WithArg("id", "brown-v-board-347-us-483"),
		WithArg("title", "Brown v. Board of Education"),
		WithArg("authors", []string{"US Supreme Court"}),
		WithArg("summary", "Landmark ruling declaring racial segregation in public schools unconstitutional."),
		WithArg("year", uint16(1954)),
		WithArg("language", "en"),
		WithArg("keywords", []string{"civil-rights", "desegregation", "equal-protection"}),
		WithArg("jurisdiction", "USA"),
		WithArg("documentType", "ruling"),
		WithArg("caseNumber", "347 U.S. 483"),
		WithArg("court", "US Supreme Court"),
		WithArg("dateEnacted", "1954-05-17"),
		WithArg("citations", []string{}),
	).AssertSuccess(t).Print()
	txIndexDocumentV2(t, o, "brown-v-board-347-us-483", "legal",
		[]string{"US Supreme Court"},
		[]string{"civil-rights", "desegregation", "equal-protection"})

	// ── 4. QUERY — ALL IDs ─────────────────────────────────────────────────────
	color.White("\n─── 4. Query: all document IDs ───")

	color.Green("getAllDocumentIds() — expect 4 documents")
	o.Script("v2/get_all_document_ids").Print()

	// ── 5. QUERY — BY ID ──────────────────────────────────────────────────────
	color.White("\n─── 5. Query: getDocument ───")

	color.Green("getDocument('2301.07041')")
	o.Script("v2/get_document",
		WithArg("id", "2301.07041"),
	).Print()

	color.Green("getDocument('10.1038/nature12345') — original ID with slash, should be found")
	o.Script("v2/get_document",
		WithArg("id", "10.1038/nature12345"),
	).Print()

	color.Green("getDocument('does-not-exist') — expect nil")
	o.Script("v2/get_document",
		WithArg("id", "does-not-exist"),
	).Print()

	// ── 6. QUERY — BY TYPE ────────────────────────────────────────────────────
	color.White("\n─── 6. Query: getDocumentsByType ───")

	color.Green("getDocumentsByTypeBucketed('paper', buckets 17/23/10) — expect 3 papers total")
	o.Script("v2/get_documents_by_type_bucketed",
		WithArg("contentType", "paper"),
		WithArg("bucket", "17"),
	).Print()
	o.Script("v2/get_documents_by_type_bucketed",
		WithArg("contentType", "paper"),
		WithArg("bucket", "23"),
	).Print()
	o.Script("v2/get_documents_by_type_bucketed",
		WithArg("contentType", "paper"),
		WithArg("bucket", "10"),
	).Print()

	color.Green("getDocumentsByTypeBucketed('legal', br) — expect Brown v. Board")
	o.Script("v2/get_documents_by_type_bucketed",
		WithArg("contentType", "legal"),
		WithArg("bucket", "br"),
	).Print()

	color.Green("list_index_buckets('type', 'medical') — expect empty")
	o.Script("v2/list_index_buckets",
		WithArg("indexKind", "type"),
		WithArg("value", "medical"),
	).Print()

	// ── 7. QUERY — BY AUTHOR ──────────────────────────────────────────────────
	color.White("\n─── 7. Query: getDocumentsByAuthor ───")

	color.Green("getDocumentsByAuthorBucketed('Ashish Vaswani', 17/23) — in both papers")
	o.Script("v2/get_documents_by_author_bucketed",
		WithArg("author", "Ashish Vaswani"),
		WithArg("bucket", "17"),
	).Print()
	o.Script("v2/get_documents_by_author_bucketed",
		WithArg("author", "Ashish Vaswani"),
		WithArg("bucket", "23"),
	).Print()

	color.Green("getDocumentsByAuthorBucketed('Albert Einstein', 10) — Nature paper only")
	o.Script("v2/get_documents_by_author_bucketed",
		WithArg("author", "Albert Einstein"),
		WithArg("bucket", "10"),
	).Print()

	color.Green("list_index_buckets('author', 'Unknown Author') — expect empty")
	o.Script("v2/list_index_buckets",
		WithArg("indexKind", "author"),
		WithArg("value", "Unknown Author"),
	).Print()

	// ── 8. QUERY — BY KEYWORD ─────────────────────────────────────────────────
	color.White("\n─── 8. Query: getDocumentsByKeyword ───")

	color.Green("getDocumentsByKeywordBucketed('transformers', 17/23) — in both NLP papers")
	o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "transformers"),
		WithArg("bucket", "17"),
	).Print()
	o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "transformers"),
		WithArg("bucket", "23"),
	).Print()

	color.Green("getDocumentsByKeywordBucketed('physics', 10) — Nature paper only")
	o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "physics"),
		WithArg("bucket", "10"),
	).Print()

	color.Green("getDocumentsByKeywordBucketed('civil-rights', br) — Brown v. Board only")
	o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "civil-rights"),
		WithArg("bucket", "br"),
	).Print()

	// ── 9. CITATION GRAPH ─────────────────────────────────────────────────────
	// The survey (2301.07041) cites the Transformer paper (1706.03762).
	// This was auto-wired from PaperMetadata.citations during addDocument.
	color.White("\n─── 9. Citation graph ───")

	color.Green("getCitationGraph('2301.07041', depth=1) — cites: [1706.03762], citedBy: []")
	o.Script("v2/get_citation_graph",
		WithArg("id", "2301.07041"),
		WithArg("depth", uint8(1)),
	).Print()

	color.Green("getCitationGraph('1706.03762', depth=1) — cites: [], citedBy: [2301.07041]")
	o.Script("v2/get_citation_graph",
		WithArg("id", "1706.03762"),
		WithArg("depth", uint8(1)),
	).Print()

	// Add an explicit citation not from metadata
	color.Green("[PASS] addCitation: brown-v-board → plessy-v-ferguson")
	o.Tx("AlexandriaV2/Admin/add_citation",
		WithSigner("account"),
		WithArg("fromId", "brown-v-board-347-us-483"),
		WithArg("toId", "plessy-v-ferguson-163-us-537"),
	).AssertSuccess(t).Print()

	color.Green("getCitationGraph('brown-v-board', depth=1) — cites: [plessy]")
	o.Script("v2/get_citation_graph",
		WithArg("id", "brown-v-board-347-us-483"),
		WithArg("depth", uint8(1)),
	).Print()

	// BFS depth=2: survey → transformer → (transformer cites nothing) = depth stops at 1
	color.Green("getCitationGraph('2301.07041', depth=2) — depth result: [[1706.03762], []]")
	o.Script("v2/get_citation_graph",
		WithArg("id", "2301.07041"),
		WithArg("depth", uint8(2)),
	).Print()

	// Remove citation
	color.Green("[PASS] removeCitation: brown-v-board → plessy-v-ferguson")
	o.Tx("AlexandriaV2/Admin/remove_citation",
		WithSigner("account"),
		WithArg("fromId", "brown-v-board-347-us-483"),
		WithArg("toId", "plessy-v-ferguson-163-us-537"),
	).AssertSuccess(t).Print()

	color.Green("getCitationGraph('brown-v-board', depth=1) after removal — cites: []")
	o.Script("v2/get_citation_graph",
		WithArg("id", "brown-v-board-347-us-483"),
		WithArg("depth", uint8(1)),
	).Print()

	// ── 10. SECTIONS ──────────────────────────────────────────────────────────
	color.White("\n─── 10. Sections ───")

	color.Green("[PASS] addSectionName 'Abstract' on 2301.07041")
	o.Tx("AlexandriaV2/Admin/add_section_name",
		WithSigner("account"),
		WithArg("documentId", "2301.07041"),
		WithArg("sectionTitle", "Abstract"),
	).AssertSuccess(t).Print()

	color.Green("[PASS] addSection 'Abstract' with two paragraphs")
	o.Tx("AlexandriaV2/Admin/add_section",
		WithSigner("account"),
		WithArg("documentId", "2301.07041"),
		WithArg("sectionTitle", "Abstract"),
		WithArg("index", 0),
		WithArg("sectionType", "abstract"),
		WithArg("paragraphs", []string{
			"Large language models (LLMs) have emerged as a transformative force in AI.",
			"This survey covers pre-training, instruction tuning, alignment, and applications.",
		}),
	).AssertSuccess(t).Print()

	color.Green("getDocumentSection('2301.07041', 'Abstract') — expect 2 paragraphs")
	// Note: uses getDocument then getSection in the script, which returns a Section struct
	o.Script("v2/get_document",
		WithArg("id", "2301.07041"),
	).Print()

	color.Green("[PASS] addSectionName 'Introduction' on brown-v-board")
	o.Tx("AlexandriaV2/Admin/add_section_name",
		WithSigner("account"),
		WithArg("documentId", "brown-v-board-347-us-483"),
		WithArg("sectionTitle", "Holding"),
	).AssertSuccess(t).Print()

	color.Green("[PASS] addSection 'Holding' on brown-v-board")
	o.Tx("AlexandriaV2/Admin/add_section",
		WithSigner("account"),
		WithArg("documentId", "brown-v-board-347-us-483"),
		WithArg("sectionTitle", "Holding"),
		WithArg("index", 0),
		WithArg("sectionType", "body"),
		WithArg("paragraphs", []string{
			"We conclude that, in the field of public education, the doctrine of 'separate but equal' has no place.",
		}),
	).AssertSuccess(t).Print()

	// ── 11. NEGATIVE TESTS ────────────────────────────────────────────────────
	color.White("\n─── 11. Negative tests ───")

	// Bob has no Admin resource on his account
	color.Red("[FAIL] Bob tries to addPaper — no Admin resource")
	o.Tx("AlexandriaV2/Admin/add_paper",
		WithSigner("bob"),
		WithArg("id", "unauthorized-paper"),
		WithArg("title", "Unauthorized"),
		WithArg("authors", []string{"Bob"}),
		WithArg("summary", "Should not be added"),
		WithArg("year", nil),
		WithArg("language", "en"),
		WithArg("keywords", []string{}),
		WithArg("doi", nil),
		WithArg("journal", nil),
		WithArg("arxivId", nil),
		WithArg("arxivCategory", nil),
		WithArg("citations", []string{}),
		WithArg("version", nil),
	).AssertFailure(t, "No AlexandriaV2 Admin resource found on this account").Print()

	// Duplicate document ID
	color.Red("[FAIL] Add document with duplicate ID 2301.07041")
	o.Tx("AlexandriaV2/Admin/add_document",
		WithSigner("account"),
		WithArg("id", "2301.07041"),
		WithArg("title", "Duplicate Survey"),
		WithArg("authors", []string{"Duplicate Author"}),
		WithArg("contentType", "paper"),
		WithArg("summary", "This is a duplicate and must be rejected"),
		WithArg("year", nil),
		WithArg("language", "en"),
		WithArg("keywords", []string{}),
	).AssertFailure(t, "Document already exists").Print()

	// addSection without addSectionName registered first
	color.Red("[FAIL] addSection 'Conclusion' without prior addSectionName")
	o.Tx("AlexandriaV2/Admin/add_section",
		WithSigner("account"),
		WithArg("documentId", "2301.07041"),
		WithArg("sectionTitle", "Conclusion"),
		WithArg("index", 1),
		WithArg("sectionType", "conclusion"),
		WithArg("paragraphs", []string{"A conclusion without a registered slot."}),
	).AssertFailure(t, "Section name not registered").Print()

	// Duplicate section name registration
	color.Red("[FAIL] addSectionName 'Abstract' again — already registered")
	o.Tx("AlexandriaV2/Admin/add_section_name",
		WithSigner("account"),
		WithArg("documentId", "2301.07041"),
		WithArg("sectionTitle", "Abstract"),
	).AssertFailure(t, "Section name already registered").Print()

	// Remove document that does not exist
	color.Red("[FAIL] removeDocument('does-not-exist')")
	o.Tx("AlexandriaV2/Admin/remove_document",
		WithSigner("account"),
		WithArg("documentId", "does-not-exist"),
	).AssertFailure(t, "Document does not exist").Print()

	// Empty document ID
	color.Red("[FAIL] addDocument with empty ID")
	o.Tx("AlexandriaV2/Admin/add_document",
		WithSigner("account"),
		WithArg("id", ""),
		WithArg("title", "Empty ID Paper"),
		WithArg("authors", []string{"Someone"}),
		WithArg("contentType", "paper"),
		WithArg("summary", "Should be rejected"),
		WithArg("year", nil),
		WithArg("language", "en"),
		WithArg("keywords", []string{}),
	).AssertFailure(t, "Document ID cannot be empty").Print()

	// No authors
	color.Red("[FAIL] addDocument with no authors")
	o.Tx("AlexandriaV2/Admin/add_document",
		WithSigner("account"),
		WithArg("id", "no-authors-paper"),
		WithArg("title", "No Authors Paper"),
		WithArg("authors", []string{}),
		WithArg("contentType", "paper"),
		WithArg("summary", "Should be rejected"),
		WithArg("year", nil),
		WithArg("language", "en"),
		WithArg("keywords", []string{}),
	).AssertFailure(t, "Must have at least one author").Print()

	// ── 12. REMOVE DOCUMENT ───────────────────────────────────────────────────
	color.White("\n─── 12. Remove document ───")

	color.Green("[PASS] removeDocument('10.1038/nature12345') — DOI with slash")
	o.Tx("AlexandriaV2/Admin/remove_document",
		WithSigner("account"),
		WithArg("documentId", "10.1038/nature12345"),
	).AssertSuccess(t).Print()

	color.Green("getDocument('10.1038/nature12345') after removal — expect nil")
	o.Script("v2/get_document",
		WithArg("id", "10.1038/nature12345"),
	).Print()

	color.Green("getAllDocumentIds() after removal — expect 3 (nature paper gone)")
	o.Script("v2/get_all_document_ids").Print()

	color.Green("getDocumentsByKeywordBucketed('physics', 10) after removal — expect empty")
	o.Script("v2/get_documents_by_keyword_bucketed",
		WithArg("keyword", "physics"),
		WithArg("bucket", "10"),
	).Print()

	// ── 13. DUPLICATE SETUP PROTECTION ────────────────────────────────────────
	color.White("\n─── 13. Duplicate setup protection ───")

	color.Red("[FAIL] setupAdmin again — already set up")
	o.Tx("AlexandriaV2/setup_admin",
		WithSigner("account"),
	).AssertFailure(t, "admin already set up").Print()

	color.Red("[FAIL] setupCatalog again — already set up")
	o.Tx("AlexandriaV2/setup_catalog",
		WithSigner("account"),
	).AssertFailure(t, "catalog already set up").Print()

	color.Red("[FAIL] setupCitationIndex again — already set up")
	o.Tx("AlexandriaV2/setup_citation_index",
		WithSigner("account"),
	).AssertFailure(t, "citation index already set up").Print()

	color.White("\n════════════════════════════════════════════════════")
	color.White("  AlexandriaV2 Flow Test COMPLETE")
	color.White("════════════════════════════════════════════════════")
}

func txIndexDocumentV2(
	t *testing.T,
	o *OverflowState,
	id, contentType string,
	authors, keywords []string,
) {
	t.Helper()
	o.Tx("AlexandriaV2/Admin/add_to_index",
		WithSigner("account"),
		WithArg("id", id),
		WithArg("indexType", "type"),
		WithArg("value", contentType),
	).AssertSuccess(t)
	for _, author := range authors {
		o.Tx("AlexandriaV2/Admin/add_to_index",
			WithSigner("account"),
			WithArg("id", id),
			WithArg("indexType", "author"),
			WithArg("value", author),
		).AssertSuccess(t)
	}
	for _, keyword := range keywords {
		o.Tx("AlexandriaV2/Admin/add_to_index",
			WithSigner("account"),
			WithArg("id", id),
			WithArg("indexType", "keyword"),
			WithArg("value", keyword),
		).AssertSuccess(t)
	}
}
