// add_section.cdc
// Add a section (with full paragraph content) directly to a document.
// This is the Admin ingestion path — bypasses Librarian review.
// Equivalent to add_chapter.cdc in the V1 upload pipeline.
//
// sectionType should be one of:
//   "abstract" | "introduction" | "methods" | "results" | "discussion"
//   "conclusion" | "body" | "bibliography" | "appendix"

import "AlexandriaV3_1"

transaction(
    documentId: String,
    sectionTitle: String,
    index: Int,
    sectionType: String,
    paragraphs: [String]
) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.addSection(
            documentId: documentId,
            sectionTitle: sectionTitle,
            index: index,
            sectionType: sectionType,
            paragraphs: paragraphs
        )
    }
}
