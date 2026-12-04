// get_documents_by_type.cdc
// Return all document IDs of a given content type.
// contentType: "paper" | "legal" | "medical" | "historical" | "article" | "standard"
//
// Usage:
//   flow scripts execute scripts/v3/get_documents_by_type.cdc \
//     --args-json '[{"type":"String","value":"paper"}]'

import "AlexandriaV3_1"

access(all)
fun main(contentType: String, bucket: String): [String] {
    return AlexandriaV3_1.getDocumentsByType(contentType: contentType, bucket: bucket)
}
