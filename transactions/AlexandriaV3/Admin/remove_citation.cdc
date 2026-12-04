// remove_citation.cdc
// Remove a citation link between two document IDs.
// Updates both the forward index (fromId → toId) and the
// inverted index (toId cited-by fromId).

import "AlexandriaV3"

transaction(fromId: String, toId: String) {
    let adminRef: auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin>(
            from: AlexandriaV3.AdminStoragePath
        ) ?? panic("No AlexandriaV3 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeCitation(fromId: fromId, toId: toId)
    }
}
