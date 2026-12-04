// add_to_index.cdc
// Register a document id in one bucketed TitleList shard (type, author, or keyword).
// indexType: "type" | "author" | "keyword"
// value: contentType string, author name, or keyword

import "AlexandriaV2"

transaction(
    id: String,
    indexType: String,
    value: String
) {
    let adminRef: auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Admin>(
            from: AlexandriaV2.AdminStoragePath
        ) ?? panic("No AlexandriaV2 Admin resource found on this account")
    }

    execute {
        self.adminRef.addToIndex(id: id, indexType: indexType, value: value)
    }
}