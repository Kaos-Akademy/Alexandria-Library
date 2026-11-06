// remove_citation.cdc
// Remove a citation link between two document IDs.
// Updates both the forward index (fromId → toId) and the
// inverted index (toId cited-by fromId).

import "AlexandriaV2"

transaction(fromId: String, toId: String) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeCitation(fromId: fromId, toId: toId)
    }
}
