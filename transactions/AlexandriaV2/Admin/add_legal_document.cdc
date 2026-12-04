// add_legal_document.cdc
// Add a legal document (constitution, court ruling, treaty, statute, regulation).
// Citations (case names, statute references) are wired into the CitationIndex.
//
// Usage example (US Supreme Court ruling):
//   id:            "brown-v-board-347-us-483"
//   title:         "Brown v. Board of Education"
//   authors:       ["US Supreme Court"]
//   summary:       "Landmark ruling declaring racial segregation in public schools unconstitutional."
//   year:          1954
//   language:      "en"
//   keywords:      ["civil-rights", "desegregation", "equal-protection"]
//   jurisdiction:  "USA"
//   documentType:  "ruling"
//   caseNumber:    "347 U.S. 483"
//   court:         "US Supreme Court"
//   dateEnacted:   "1954-05-17"
//   citations:     ["plessy-v-ferguson-163-us-537"]

import "AlexandriaV2"

transaction(
    id: String,
    title: String,
    authors: [String],
    summary: String,
    year: UInt16?,
    language: String,
    keywords: [String],
    jurisdiction: String,
    documentType: String,
    caseNumber: String?,
    court: String?,
    dateEnacted: String?,
    citations: [String]
) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        let meta = AlexandriaV2.LegalMetadata(
            jurisdiction: jurisdiction,
            documentType: documentType,
            caseNumber: caseNumber,
            court: court,
            dateEnacted: dateEnacted,
            citations: citations
        )

        self.adminRef.addDocumentOnly(
            id: id,
            title: title,
            authors: authors,
            contentType: "legal",
            summary: summary,
            year: year,
            language: language,
            keywords: keywords,
            metadata: meta
        )
    }
}
