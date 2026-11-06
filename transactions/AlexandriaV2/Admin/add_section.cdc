// add_section.cdc
// Add a section (with full paragraph content) directly to a document.
// This is the Admin ingestion path — bypasses Librarian review.
// Equivalent to add_chapter.cdc in the V1 upload pipeline.
//
// sectionType should be one of:
//   "abstract" | "introduction" | "methods" | "results" | "discussion"
//   "conclusion" | "body" | "bibliography" | "appendix"

import "AlexandriaV2"

transaction(
    documentId: String,
    sectionTitle: String,
    index: Int,
    sectionType: String,
    paragraphs: [String]
) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        let section = AlexandriaV2.Section(
            documentId,
            sectionTitle,
            index,
            sectionType,
            paragraphs
        )
        self.adminRef.addSection(documentId: documentId, section: section)
    }
}
