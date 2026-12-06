import {
  HEDERA_MAINNET_CAIP2,
  HEDERA_TESTNET_CAIP2,
} from '@x402/hedera'
import {
  AccountId,
  Client,
} from '@hiero-ledger/sdk'
import {
  hederaNetwork,
  hashscanBase,
  loadLibraryEnv,
  parseOperatorPrivateKey,
  requireEnv,
  type HederaNet,
} from './env.js'

export type HederaProfile = {
  network: HederaNet
  caip2: `${string}:${string}`
  operatorId: string
  operatorKey: string
  topicId: string
  inferencePayeeAccountId: string
}

export type PublicHederaProfile = {
  network: HederaNet
  caip2: `${string}:${string}`
  operatorId: string
  topicId: string
  facilitatorUrl: string
  hashscanTopicUrl: string
}

const X402_FACILITATOR_TESTNET = 'https://x402.org/facilitator'
const X402_FACILITATOR_MAINNET = 'https://api.blocky402.com'

export function hederaCaip2ForNetwork(net: HederaNet): `${string}:${string}` {
  if (net === 'mainnet') return HEDERA_MAINNET_CAIP2
  return HEDERA_TESTNET_CAIP2
}

export function hederaNetFromCaip2(caip2: string): HederaNet {
  const lower = caip2.toLowerCase()
  if (lower.includes('mainnet')) return 'mainnet'
  if (lower.includes('previewnet')) return 'previewnet'
  return 'testnet'
}

export function facilitatorUrlForNetwork(net: HederaNet): string {
  if (net === 'mainnet') {
    return process.env.X402_FACILITATOR_URL?.trim() || X402_FACILITATOR_MAINNET
  }
  return X402_FACILITATOR_TESTNET
}

function profileSortKey(p: HederaProfile): number {
  if (p.network === 'mainnet') return 0
  if (p.network === 'testnet') return 1
  return 2
}

function loadPrefixedProfile(
  prefix: 'TESTNET' | 'MAINNET',
  network: HederaNet
): HederaProfile | null {
  const operatorId = process.env[`${prefix}_HEDERA_OPERATOR_ID`]?.trim()
  const operatorKey = process.env[`${prefix}_HEDERA_OPERATOR_KEY`]?.trim()
  const topicId = process.env[`${prefix}_HEDERA_TOPIC_ID`]?.trim()
  if (!operatorId || !operatorKey || !topicId) return null

  const inferencePayee =
    process.env[`${prefix}_HOP_INFERENCE_PAYEE`]?.trim() ||
    process.env[`${prefix}_HEDERA_PAYEE_ID`]?.trim() ||
    operatorId

  return {
    network,
    caip2: hederaCaip2ForNetwork(network),
    operatorId,
    operatorKey,
    topicId,
    inferencePayeeAccountId: inferencePayee,
  }
}

function loadPrimaryProfile(): HederaProfile {
  const network = hederaNetwork()
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const inferencePayee =
    process.env.HOP_INFERENCE_PAYEE?.trim() || operatorId
  return {
    network,
    caip2: hederaCaip2ForNetwork(network),
    operatorId,
    operatorKey: requireEnv('HEDERA_OPERATOR_KEY'),
    topicId: requireEnv('HEDERA_TOPIC_ID'),
    inferencePayeeAccountId: inferencePayee,
  }
}

let cachedProfiles: HederaProfile[] | null = null

export function listHederaProfiles(): HederaProfile[] {
  if (cachedProfiles) return cachedProfiles
  loadLibraryEnv()

  const primary = loadPrimaryProfile()
  const byNetwork = new Map<HederaNet, HederaProfile>()
  byNetwork.set(primary.network, primary)

  if (primary.network !== 'testnet') {
    const testnet = loadPrefixedProfile('TESTNET', 'testnet')
    if (testnet) byNetwork.set('testnet', testnet)
  }
  if (primary.network !== 'mainnet') {
    const mainnet = loadPrefixedProfile('MAINNET', 'mainnet')
    if (mainnet) byNetwork.set('mainnet', mainnet)
  }

  cachedProfiles = [...byNetwork.values()].sort(
    (a, b) => profileSortKey(a) - profileSortKey(b)
  )
  return cachedProfiles
}

/** Clear profile cache (tests). */
export function resetHederaProfilesCache(): void {
  cachedProfiles = null
}

export function getHederaProfile(network: HederaNet): HederaProfile {
  const profile = listHederaProfiles().find((p) => p.network === network)
  if (!profile) {
    throw new Error(`No Hedera profile configured for ${network}`)
  }
  return profile
}

export function listPublicHederaProfiles(): PublicHederaProfile[] {
  return listHederaProfiles().map((p) => ({
    network: p.network,
    caip2: p.caip2,
    operatorId: p.operatorId,
    topicId: p.topicId,
    facilitatorUrl: facilitatorUrlForNetwork(p.network),
    hashscanTopicUrl: `${hashscanBase(p.network)}/topic/${p.topicId}`,
  }))
}

export function createHederaClient(network?: HederaNet): Client {
  const net = network ?? hederaNetwork()
  let operatorId: string
  let operatorKeyHex: string

  if (network) {
    const profile = getHederaProfile(network)
    operatorId = profile.operatorId
    operatorKeyHex = profile.operatorKey
  } else {
    operatorId = requireEnv('HEDERA_OPERATOR_ID')
    operatorKeyHex = requireEnv('HEDERA_OPERATOR_KEY')
  }

  const client =
    net === 'mainnet'
      ? Client.forMainnet()
      : net === 'previewnet'
        ? Client.forPreviewnet()
        : Client.forTestnet()
  client.setOperator(
    AccountId.fromString(operatorId),
    parseOperatorPrivateKey(operatorKeyHex)
  )
  return client
}