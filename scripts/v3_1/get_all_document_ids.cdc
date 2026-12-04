// get_all_document_ids.cdc
// Return all document IDs currently registered in the V2 library.
// Returns an empty array if the catalog has no documents yet.
//
// Usage:
//   flow scripts execute scripts/v3/get_all_document_ids.cdc

import "AlexandriaV3_1"

access(all)
fun main(): [String] {
    return AlexandriaV3_1.getAllDocumentIds()
}
