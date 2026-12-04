// add_citation.cdc
// Explicitly add a citation link between two document IDs.
// Use this to:
//   - Backfill citation links for documents uploaded without metadata
//   - Link Gutenberg books to their sources (fromId = book title, toId = referenced work)
//   - Link any two documents regardless of whether they are stored in V2 or V1
//
// Both fromId and toId are arbitrary strings — they do not need to exist
// in the DocumentCatalog. This allows linking to external works not yet uploaded.

import "AlexandriaV3_1"

transaction(fromId: String, toId: String) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.addCitation(fromId: fromId, toId: toId)
    }
}
