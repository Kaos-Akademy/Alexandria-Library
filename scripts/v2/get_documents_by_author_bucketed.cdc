// get_documents_by_author_bucketed.cdc
// Return document IDs by author within one index bucket.

import "AlexandriaV2"

access(all)
fun main(author: String, bucket: String): [String] {
    return AlexandriaV2.getDocumentsByAuthorBucketed(author: author, bucket: bucket)
}