// get_documents_by_keyword_bucketed.cdc
// Return document IDs by keyword within one index bucket.

import "AlexandriaV2"

access(all)
fun main(keyword: String, bucket: String): [String] {
    return AlexandriaV2.getDocumentsByKeywordBucketed(keyword: keyword, bucket: bucket)
}