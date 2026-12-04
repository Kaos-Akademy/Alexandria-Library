// remove_citation.cdc
// Remove a citation link between two document IDs.
// Updates both the forward index (fromId → toId) and the
// inverted index (toId cited-by fromId).

import "AlexandriaV3_1"

transaction(fromId: String, toId: String) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.removeCitation(fromId: fromId, toId: toId)
    }
}
