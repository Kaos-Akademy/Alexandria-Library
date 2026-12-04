// list_index_buckets.cdc
// List bucket keys for a type / author / keyword index dimension.
// indexKind: "type" | "author" | "keyword"

import "AlexandriaV2"

access(all)
fun main(indexKind: String, value: String): [String] {
    return AlexandriaV2.getIndexBuckets(indexKind: indexKind, value: value)
}