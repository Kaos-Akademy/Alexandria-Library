// get_book.cdc (V2 bridge)
// Fetch a book from the original Alexandria.cdc contract via the V2 bridge.
// Provides a single entry point — callers never need to know which contract
// version a piece of content lives in.
//
// Usage:
//   flow scripts execute scripts/v2/get_book.cdc \
//     --args-json '[{"type":"String","value":"Moby Dick"}]'

import "AlexandriaV2"
import "Alexandria"

access(all)
fun main(title: String): &Alexandria.Book? {
    return AlexandriaV2.getBook(title: title)
}
