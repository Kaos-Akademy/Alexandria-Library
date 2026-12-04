// remove_section.cdc
// Remove a section resource from storage and update the section registry.

import "AlexandriaV3_1"

transaction(
    documentId: String,
    sectionTitle: String
) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeSection(documentId: documentId, sectionTitle: sectionTitle)
    }
}