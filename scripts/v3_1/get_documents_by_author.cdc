// get_documents_by_author.cdc
// Return all V2 document IDs attributed to a given author.
// Author string must match exactly what was passed during addDocument.
//
// Usage:
//   flow scripts execute scripts/v3/get_documents_by_author.cdc \
//     --args-json '[{"type":"String","value":"Albert Einstein"}]'

import "AlexandriaV3_1"

access(all)
fun main(author: String, bucket: String): [String] {
    return AlexandriaV3_1.getDocumentsByAuthor(author: author, bucket: bucket)
}
