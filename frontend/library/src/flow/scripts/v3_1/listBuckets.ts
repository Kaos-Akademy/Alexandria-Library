import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'

/** Mainnet papers corpus uses AlexandriaV2 on the Alexandria-II account (V3_1 not deployed yet). */
export const listBuckets = () => `
import AlexandriaV2 from ${ALEXANDRIA_V3_1_ADDRESS}

access(all) fun main(indexKind: String, value: String): [String] {
    return AlexandriaV2.getIndexBuckets(indexKind: indexKind, value: value)
}
`