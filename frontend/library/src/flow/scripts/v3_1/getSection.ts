import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

export const getSection = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(id: String, sectionTitle: String): AlexandriaV2.Section? {
    return AlexandriaV2.getDocumentSection(id: id, sectionTitle: sectionTitle)
}
`