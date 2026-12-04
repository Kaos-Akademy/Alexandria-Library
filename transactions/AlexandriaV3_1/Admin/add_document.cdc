// add_document.cdc
// Generic document transaction — use for articles, standards, or any content type
// that does not yet have a dedicated metadata transaction.
// For scientific papers use add_paper.cdc; for legal texts use add_legal_document.cdc.

import "AlexandriaV3_1"

transaction(
    id: String,
    title: String,
    authors: [String],
    contentType: String,
    summary: String,
    year: UInt16?,
    language: String,
    keywords: [String]
) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.addDocument(
            id: id,
            title: title,
            authors: authors,
            contentType: contentType,
            summary: summary,
            year: year,
            language: language,
            keywords: keywords,
            metadata: nil
        )
    }
}
