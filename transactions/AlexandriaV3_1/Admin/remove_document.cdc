// remove_document.cdc
// Remove a document from the library entirely.
// This destroys the Document resource, deregisters it from the DocumentCatalog,
// and emits a DocumentRemoved event.
// Note: TitleList shard entries are NOT pruned (append-only shards) —
// the catalog is the source of truth for existence.

import "AlexandriaV3_1"

transaction(documentId: String) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeDocument(id: documentId)
    }
}
