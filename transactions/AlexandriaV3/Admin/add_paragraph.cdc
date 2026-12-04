// add_paragraph.cdc
// Append one paragraph to an existing section (borrow-only mutation on section path).

import "AlexandriaV3"

transaction(
    documentId: String,
    sectionTitle: String,
    paragraph: String
) {
    let adminRef: auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin>(
            from: AlexandriaV3.AdminStoragePath
        ) ?? panic("No AlexandriaV3 Admin resource found on this account")
    }

    execute {
        self.adminRef.addParagraph(documentId: documentId, sectionTitle: sectionTitle, paragraph: paragraph)
    }
}