// add_to_index.cdc
// Register a document id in one TitleList shard (type, author, or keyword).
// indexType: "type" | "author" | "keyword"
// value: contentType string, author name, or keyword

import "AlexandriaV3"

transaction(
    id: String,
    indexType: String,
    value: String
) {
    let adminRef: auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3.AdminActions) &AlexandriaV3.Admin>(
            from: AlexandriaV3.AdminStoragePath
        ) ?? panic("No AlexandriaV3 Admin resource found on this account")
    }

    execute {
        self.adminRef.addToIndex(id: id, indexType: indexType, value: value)
    }
}