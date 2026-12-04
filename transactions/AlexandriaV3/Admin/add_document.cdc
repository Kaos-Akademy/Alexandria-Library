// add_document.cdc
// Generic document transaction — use for articles, standards, or any content type
// that does not yet have a dedicated metadata transaction.
// For scientific papers use add_paper.cdc; for legal texts use add_legal_document.cdc.

import "AlexandriaV3"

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
    let adminRef: auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin>(
            from: AlexandriaV3.AdminStoragePath
        ) ?? panic("No AlexandriaV3 Admin resource found on this account")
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
