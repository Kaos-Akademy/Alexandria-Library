import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

export const getDocumentSectionTitles = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(id: String): [String] {
    if let doc = AlexandriaV2.getDocument(id: id) {
        return doc.getSectionTitles()
    }
    return []
}
`