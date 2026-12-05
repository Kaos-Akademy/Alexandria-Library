import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

export const listIdsByKeyword = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(keyword: String, bucket: String): [String] {
    return AlexandriaV2.getDocumentsByKeywordBucketed(keyword: keyword, bucket: bucket)
}
`