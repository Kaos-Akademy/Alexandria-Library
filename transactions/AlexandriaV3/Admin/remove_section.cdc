// remove_section.cdc
// Remove a section resource from storage and update the section registry.

import "AlexandriaV3"

transaction(
    documentId: String,
    sectionTitle: String
) {
    let adminRef: auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin>(
            from: AlexandriaV3.AdminStoragePath
        ) ?? panic("No AlexandriaV3 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeSection(documentId: documentId, sectionTitle: sectionTitle)
    }
}