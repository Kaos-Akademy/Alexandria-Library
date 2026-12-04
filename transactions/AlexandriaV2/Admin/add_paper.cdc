// add_paper.cdc
// Add a scientific paper with full PaperMetadata.
// Citations in `citations` are stored on PaperMetadata but are NOT wired into
// CitationIndex in this transaction — call Admin/add_citation for each link.
//
// Usage example (arXiv paper):
//   id:            "2301.07041"
//   title:         "A Survey of Large Language Models"
//   authors:       ["Wayne Xin Zhao", "Kun Zhou", ...]
//   contentType:   "paper"
//   summary:       "Abstract text..."
//   year:          2023
//   language:      "en"
//   keywords:      ["large-language-models", "nlp", "transformers"]
//   doi:           nil  (arXiv preprint has no DOI until published)
//   journal:       nil
//   arxivId:       "2301.07041"
//   arxivCategory: "cs.CL"
//   citations:     ["1706.03762", "2005.14165", ...]  (arXiv IDs or DOIs)
//   version:       "v13"

import "AlexandriaV2"

transaction(
    id: String,
    title: String,
    authors: [String],
    summary: String,
    year: UInt16?,
    language: String,
    keywords: [String],
    doi: String?,
    journal: String?,
    arxivId: String?,
    arxivCategory: String?,
    citations: [String],
    version: String?
) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        let meta = AlexandriaV2.PaperMetadata(
            doi: doi,
            journal: journal,
            arxivId: arxivId,
            arxivCategory: arxivCategory,
            citations: citations,
            version: version
        )

        self.adminRef.addDocumentOnly(
            id: id,
            title: title,
            authors: authors,
            contentType: "paper",
            summary: summary,
            year: year,
            language: language,
            keywords: keywords,
            metadata: meta
        )
    }
}
