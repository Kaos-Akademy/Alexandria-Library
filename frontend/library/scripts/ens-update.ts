/**
 * One-time ENSIP-26 text record update on Ethereum mainnet.
 * Run only after production /api/mcp returns real x402 payment errors.
 *
 * Requires:
 *   ENS_OWNER_PRIVATE_KEY  — holder of alexandrialibrary.eth
 *   ETH_MAINNET_RPC_URL      — optional (viem default if unset)
 *
 *   npm run ens:update
 */
import { createPublicClient, createWalletClient, http, namehash } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'
import { loadLibraryEnv, requireEnv } from '../hedera/env.js'
import { hederaCaip2Network } from '../hedera/x402.js'
import {
  ALEXANDRIA_ENS_NAME,
  buildAlexandriaEnsTextRecords,
  PRODUCTION_ORIGIN,
} from './ens-records.js'

loadLibraryEnv()

const resolverAbi = [
  {
    name: 'setText',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'node', type: 'bytes32' },
      { name: 'key', type: 'string' },
      { name: 'value', type: 'string' },
    ],
    outputs: [],
  },
] as const

async function main(): Promise<void> {
  const pk = requireEnv('ENS_OWNER_PRIVATE_KEY')
  const account = privateKeyToAccount(
    pk.startsWith('0x') ? (pk as `0x${string}`) : (`0x${pk}` as `0x${string}`)
  )
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const records = buildAlexandriaEnsTextRecords({
    operatorId,
    networkCaip2: hederaCaip2Network(),
    origin: PRODUCTION_ORIGIN,
  })

  const transport = http(process.env.ETH_MAINNET_RPC_URL?.trim() || undefined)
  const publicClient = createPublicClient({ chain: mainnet, transport })
  const walletClient = createWalletClient({
    account,
    chain: mainnet,
    transport,
  })

  const resolver = await publicClient.getEnsResolver({
    name: ALEXANDRIA_ENS_NAME,
  })
  if (!resolver) {
    throw new Error(`No resolver for ${ALEXANDRIA_ENS_NAME}`)
  }

  const node = namehash(ALEXANDRIA_ENS_NAME)
  const keys = Object.keys(records) as (keyof typeof records)[]

  for (const key of keys) {
    const hash = await walletClient.writeContract({
      address: resolver,
      abi: resolverAbi,
      functionName: 'setText',
      args: [node, key, records[key]],
    })
    await publicClient.waitForTransactionReceipt({ hash })
    console.log(`set ${key}`)
  }

  console.log(`\nDONE  ens:update  ${ALEXANDRIA_ENS_NAME}\n`)
  console.log('Run npm run ens:verify to confirm.')
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  ens:update\n${msg}`)
  process.exit(1)
})