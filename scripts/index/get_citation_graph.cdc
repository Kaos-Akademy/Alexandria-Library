import "AlexandriaIndex"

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
        cites: AlexandriaIndex.getCites(id: id),
        citedBy: AlexandriaIndex.getCitedBy(id: id),
        depth: AlexandriaIndex.getCitationDepth(id: id, depth: depth)
    )
}