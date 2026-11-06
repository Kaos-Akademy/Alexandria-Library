// get_documents_by_type.cdc
// Return all document IDs of a given content type.
// contentType: "paper" | "legal" | "medical" | "historical" | "article" | "standard"
//
// Usage:
//   flow scripts execute scripts/v2/get_documents_by_type.cdc \
//     --args-json '[{"type":"String","value":"paper"}]'

import "AlexandriaV2"

access(all)
fun main(contentType: String): [String] {
    return AlexandriaV2.getDocumentsByType(contentType: contentType)
}
