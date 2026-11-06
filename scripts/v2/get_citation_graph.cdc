// get_citation_graph.cdc
// Query the citation graph for a document ID.
//
// Returns a struct with:
//   - cites:    IDs that this document cites (outbound)
//   - citedBy:  IDs that cite this document (inbound)
//   - depth:    BFS forward traversal up to `depth` hops
//               (each element is one hop level)
//
// Usage:
//   flow scripts execute scripts/v2/get_citation_graph.cdc \
//     --args-json '[{"type":"String","value":"2301.07041"},{"type":"UInt8","value":"2"}]'

import "AlexandriaV2"

access(all)
struct CitationGraph {
    access(all) let id: String
    access(all) let cites: [String]
    access(all) let citedBy: [String]
    access(all) let depth: [[String]]

    init(id: String, cites: [String], citedBy: [String], depth: [[String]]) {
        self.id = id
        self.cites = cites
        self.citedBy = citedBy
        self.depth = depth
    }
}

access(all)
fun main(id: String, depth: UInt8): CitationGraph {
    return CitationGraph(
        id: id,
        cites: AlexandriaV2.getCites(id: id),
        citedBy: AlexandriaV2.getCitedBy(id: id),
        depth: AlexandriaV2.getCitationDepth(id: id, depth: depth)
    )
}
