import "AlexandriaIndex"

access(all)
fun main(contentType: String, bucket: String, offset: Int, limit: Int): [String] {
    return AlexandriaIndex.listIdsByType(
        contentType: contentType,
        bucket: bucket,
        offset: offset,
        limit: limit
    )
}