// AlexandriaIndex — paginated on-chain discovery API for AlexandriaV3_1.
// Mirror these queries in Convex; use this contract when off-chain index is unavailable.

import "AlexandriaV3_1"

access(all)
contract AlexandriaIndex {

    access(all) fun contentTypes(): [String] {
        return [
            "paper",
            "legal",
            "medical",
            "historical",
            "article",
            "standard"
        ]
    }

    access(all) fun listBuckets(indexKind: String, value: String): [String] {
        return AlexandriaV3_1.getIndexBuckets(indexKind: indexKind, value: value)
    }

    access(all) fun listIdsByType(
        contentType: String,
        bucket: String,
        offset: Int,
        limit: Int
    ): [String] {
        return AlexandriaV3_1.getDocumentsByTypeSlice(
            contentType: contentType,
            bucket: bucket,
            offset: offset,
            limit: limit
        )
    }

    access(all) fun listIdsByAuthor(
        author: String,
        bucket: String,
        offset: Int,
        limit: Int
    ): [String] {
        return AlexandriaV3_1.getDocumentsByAuthorSlice(
            author: author,
            bucket: bucket,
            offset: offset,
            limit: limit
        )
    }

    access(all) fun listIdsByKeyword(
        keyword: String,
        bucket: String,
        offset: Int,
        limit: Int
    ): [String] {
        return AlexandriaV3_1.getDocumentsByKeywordSlice(
            keyword: keyword,
            bucket: bucket,
            offset: offset,
            limit: limit
        )
    }

    access(all) fun indexBucketForId(id: String): String {
        return AlexandriaV3_1.indexBucket(id: id)
    }

    access(all) fun documentExists(id: String): Bool {
        return AlexandriaV3_1.documentExists(id: id)
    }

    access(all) fun getContentType(id: String): String? {
        return AlexandriaV3_1.getContentType(id: id)
    }

    access(all) fun getDocument(id: String): &AlexandriaV3_1.Document? {
        return AlexandriaV3_1.getDocument(id: id)
    }

    access(all) fun getCites(id: String): [String] {
        return AlexandriaV3_1.getCites(id: id)
    }

    access(all) fun getCitedBy(id: String): [String] {
        return AlexandriaV3_1.getCitedBy(id: id)
    }

    access(all) fun getCitationDepth(id: String, depth: UInt8): [[String]] {
        return AlexandriaV3_1.getCitationDepth(id: id, depth: depth)
    }

    init() {}
}