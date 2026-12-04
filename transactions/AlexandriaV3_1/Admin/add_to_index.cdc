// add_to_index.cdc
// Register a document id in one TitleList shard (type, author, or keyword).
// indexType: "type" | "author" | "keyword"
// value: contentType string, author name, or keyword

import "AlexandriaV3_1"

transaction(
    id: String,
    indexType: String,
    value: String
) {
    let adminRef: auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin

    prepare(signer: auth(BorrowValue) &Account) {
        self.adminRef = signer.storage.borrow<auth(AlexandriaV3_1.AdminActions) &AlexandriaV3_1.Admin>(
            from: AlexandriaV3_1.AdminStoragePath
        ) ?? panic("No AlexandriaV3_1 Admin resource found on this account")
    }

    execute {
        self.adminRef.addToIndex(id: id, indexType: indexType, value: value)
    }
}