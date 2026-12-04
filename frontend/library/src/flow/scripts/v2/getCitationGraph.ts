// Returns the citation graph for a document ID.
// cites:   IDs this paper cites (outbound)
// citedBy: IDs that cite this paper (inbound)
// depth:   BFS forward traversal — each element is one hop level
export const getCitationGraph = () => `
import AlexandriaV2 from 0xfed1adffd14ea9d0

access(all) struct CitationGraph {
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

access(all) fun main(id: String, depth: UInt8): CitationGraph {
    return CitationGraph(
        id: id,
        cites: AlexandriaV2.getCites(id: id),
        citedBy: AlexandriaV2.getCitedBy(id: id),
        depth: AlexandriaV2.getCitationDepth(id: id, depth: depth)
    )
}
`
