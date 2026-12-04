// get_document.cdc
// Fetch a V2 document by its ID.
// Returns nil if the document does not exist.
//
// Usage:
//   flow scripts execute scripts/v3/get_document.cdc \
//     --args-json '[{"type":"String","value":"2301.07041"}]'

import "AlexandriaV3_1"

access(all)
fun main(id: String): &AlexandriaV3_1.Document? {
    return AlexandriaV3_1.getDocument(id: id)
}
