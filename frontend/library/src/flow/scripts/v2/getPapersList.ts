// Returns a flat list of all papers on-chain from AlexandriaV2.
// Each PaperInfo includes basic metadata + direct citation IDs from the CitationIndex.
// The arXiv category is surface via the keywords array (the ingest pipeline stores
// arxivCategory as a keyword, e.g. "cs.AI", "astro-ph", "math.NT").
export const getPapersList = () => `
import AlexandriaV2 from 0xfed1adffd14ea9d0

access(all) struct PaperInfo {
    access(all) let id: String
    access(all) let title: String
    access(all) let authors: [String]
    access(all) let summary: String
    access(all) let year: UInt16?
    access(all) let keywords: [String]
    access(all) let cites: [String]
    access(all) let citedBy: [String]

    init(
        id: String,
        title: String,
        authors: [String],
        summary: String,
        year: UInt16?,
        keywords: [String],
        cites: [String],
        citedBy: [String]
    ) {
        self.id = id
        self.title = title
        self.authors = authors
        self.summary = summary
        self.year = year
        self.keywords = keywords
        self.cites = cites
        self.citedBy = citedBy
    }
}

access(all) fun main(): [PaperInfo] {
    let ids = AlexandriaV2.getDocumentsByType(contentType: "paper")
    var out: [PaperInfo] = []
    for id in ids {
        if let doc = AlexandriaV2.getDocument(id: id) {
            out.append(PaperInfo(
                id: id,
                title: doc.title,
                authors: doc.authors,
                summary: doc.summary,
                year: doc.year,
                keywords: doc.keywords,
                cites: AlexandriaV2.getCites(id: id),
                citedBy: AlexandriaV2.getCitedBy(id: id)
            ))
        }
    }
    return out
}
`
