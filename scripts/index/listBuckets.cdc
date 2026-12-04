import "AlexandriaIndex"

access(all)
fun main(indexKind: String, value: String): [String] {
    return AlexandriaIndex.listBuckets(indexKind: indexKind, value: value)
}