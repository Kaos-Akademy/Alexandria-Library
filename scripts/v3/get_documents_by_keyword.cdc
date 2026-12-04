// get_documents_by_keyword.cdc
// Return all V2 document IDs tagged with a given keyword.
// Keywords are exact-match strings set during addDocument.
//
// Usage:
//   flow scripts execute scripts/v3/get_documents_by_keyword.cdc \
//     --args-json '[{"type":"String","value":"machine-learning"}]'

import "AlexandriaV3"

access(all)
fun main(keyword: String): [String] {
    return AlexandriaV3.getDocumentsByKeyword(keyword: keyword)
}
