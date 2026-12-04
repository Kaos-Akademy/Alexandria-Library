// add_section_name.cdc
// Register an expected section title on a document.
// This guides Librarians on what content is still missing and enables
// them to submit sections for that slot. Must be called before addSection
// or submitSection for a given sectionTitle.

import "AlexandriaV3_1"

transaction(documentId: String, sectionTitle: String) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.addSectionName(documentId: documentId, sectionTitle: sectionTitle)
    }
}
