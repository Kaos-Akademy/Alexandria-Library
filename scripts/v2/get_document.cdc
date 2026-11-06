// get_document.cdc
// Fetch a V2 document by its ID.
// Returns nil if the document does not exist.
//
// Usage:
//   flow scripts execute scripts/v2/get_document.cdc \
//     --args-json '[{"type":"String","value":"2301.07041"}]'

import "AlexandriaV2"

access(all)
fun main(id: String): &AlexandriaV2.Document? {
    return AlexandriaV2.getDocument(id: id)
}
