import "AlexandriaIndex"

access(all)
fun main(author: String, bucket: String, offset: Int, limit: Int): [String] {
    return AlexandriaIndex.listIdsByAuthor(
        author: author,
        bucket: bucket,
        offset: offset,
        limit: limit
    )
}