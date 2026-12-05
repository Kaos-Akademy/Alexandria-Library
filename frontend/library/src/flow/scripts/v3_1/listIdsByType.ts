import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

export const listIdsByType = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(contentType: String, bucket: String): [String] {
    return AlexandriaV2.getDocumentsByTypeBucketed(contentType: contentType, bucket: bucket)
}
`