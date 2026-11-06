// remove_document.cdc
// Remove a document from the library entirely.
// This destroys the Document resource, deregisters it from the DocumentCatalog,
// and emits a DocumentRemoved event.
// Note: TitleList shard entries are NOT pruned (append-only shards) —
// the catalog is the source of truth for existence.

import "AlexandriaV2"

transaction(documentId: String) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeDocument(id: documentId)
    }
}
