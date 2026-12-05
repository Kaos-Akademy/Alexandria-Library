import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

export const getDocument = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(id: String): &AlexandriaV2.Document? {
    return AlexandriaV2.getDocument(id: id)
}
`