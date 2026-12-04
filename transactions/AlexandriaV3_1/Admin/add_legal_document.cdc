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

import "AlexandriaV3_1"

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
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        let meta = AlexandriaV3_1.LegalMetadata(
            jurisdiction: jurisdiction,
            documentType: documentType,
            caseNumber: caseNumber,
            court: court,
            dateEnacted: dateEnacted,
            citations: citations
        )

        self.adminRef.addDocument(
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
