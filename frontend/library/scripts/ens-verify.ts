/**
 * Read-only: resolve ENSIP-26 text records on mainnet.
 *
 *   npm run ens:verify
 */
import { createPublicClient, http, namehash } from 'viem'
import { mainnet } from 'viem/chains'
import { loadLibraryEnv, requireEnv } from '../hedera/env.js'
import { hederaCaip2Network } from '../hedera/x402.js'
import {
  ALEXANDRIA_ENS_NAME,
  buildAlexandriaEnsTextRecords,
  PRODUCTION_ORIGIN,
} from './ens-records.js'

loadLibraryEnv()

const textResolverAbi = [
  {
    name: 'text',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'node', type: 'bytes32' },
      { name: 'key', type: 'string' },
    ],
    outputs: [{ name: '', type: 'string' }],
  },
] as const

async function readEnsText(
  publicClient: ReturnType<typeof createPublicClient>,
  resolver: `0x${string}`,
  key: string
): Promise<string> {
  const node = namehash(ALEXANDRIA_ENS_NAME)
  const value = await publicClient.readContract({
    address: resolver,
    abi: textResolverAbi,
    functionName: 'text',
    args: [node, key],
  })
  return value
}

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const expected = buildAlexandriaEnsTextRecords({
    operatorId,
    networkCaip2: hederaCaip2Network(),
    origin: PRODUCTION_ORIGIN,
  })

  const publicClient = createPublicClient({
    chain: mainnet,
    transport: http(process.env.ETH_MAINNET_RPC_URL?.trim() || undefined),
  })

  const resolver = await publicClient.getEnsResolver({
    name: ALEXANDRIA_ENS_NAME,
  })
  if (!resolver) {
    throw new Error(`No resolver for ${ALEXANDRIA_ENS_NAME}`)
  }

  const keys = Object.keys(expected) as (keyof typeof expected)[]
  for (const key of keys) {
    const onChain = await readEnsText(publicClient, resolver, key)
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