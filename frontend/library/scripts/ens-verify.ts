/**
 * Read-only: resolve ENSIP-26 text records on mainnet (Universal Resolver).
 *
 *   npm run ens:verify
 */
import { createPublicClient } from 'viem'
import { mainnet } from 'viem/chains'
import { normalize } from 'viem/ens'
import { loadLibraryEnv, requireEnv } from '../hedera/env.js'
import { hederaCaip2Network } from '../hedera/x402.js'
import {
  ALEXANDRIA_ENS_NAME,
  buildAlexandriaEnsTextRecords,
  PRODUCTION_ORIGIN,
} from './ens-records.js'
import { ethMainnetHttpTransport } from './ens-mainnet-rpc.js'

loadLibraryEnv()

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const expected = buildAlexandriaEnsTextRecords({
    operatorId,
    networkCaip2: hederaCaip2Network(),
    origin: PRODUCTION_ORIGIN,
  })

  const publicClient = createPublicClient({
    chain: mainnet,
    transport: ethMainnetHttpTransport(),
  })

  const name = normalize(ALEXANDRIA_ENS_NAME)
  const keys = Object.keys(expected) as (keyof typeof expected)[]

  for (const key of keys) {
    const onChain = await publicClient.getEnsText({ name, key })
    if (onChain !== expected[key]) {
      throw new Error(
        `ENS ${key} mismatch.\n  on-chain: ${onChain}\n  expected: ${expected[key]}`
      )
    }
  }

  console.log(`\nPASS  ens:verify  ${ALEXANDRIA_ENS_NAME}\n`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  ens:verify\n${msg}`)
  process.exit(1)
})