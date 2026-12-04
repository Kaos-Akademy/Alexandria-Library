// get_documents_by_type_bucketed.cdc
// Return document IDs of a content type within one index bucket.

import "AlexandriaV2"

access(all)
fun main(contentType: String, bucket: String): [String] {
    return AlexandriaV2.getDocumentsByTypeBucketed(contentType: contentType, bucket: bucket)
}