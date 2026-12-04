import "AlexandriaIndex"

access(all)
fun main(keyword: String, bucket: String, offset: Int, limit: Int): [String] {
    return AlexandriaIndex.listIdsByKeyword(
        keyword: keyword,
        bucket: bucket,
        offset: offset,
        limit: limit
    )
}