/**
 * Smoke test: write one ledger entry and read it back from the mirror.
 *
 * Usage (from frontend/library):
 *   npm run hedera:verify
 */
import {
  hashscanBase,
  hederaNetwork,
  loadLibraryEnv,
  mirrorApiBase,
  requireEnv,
} from './env.js'
import { writeLedgerEntry, type TransactionEntry } from './ledger.js'

loadLibraryEnv()

type MirrorMessage = {
  sequence_number: number
  message: string
}

type MirrorMessagesResponse = {
  messages?: MirrorMessage[]
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchMessageBySequence(
  topicId: string,
  sequence: string
): Promise<MirrorMessage | null> {
  const seqNum = Number(sequence)
  const base = mirrorApiBase()
  const topicPath = encodeURIComponent(topicId)

  for (let attempt = 0; attempt < 12; attempt++) {
    const url = `${base}/topics/${topicPath}/messages?sequencenumber=${seqNum}&limit=1&order=asc`
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as MirrorMessagesResponse
      const hit = data.messages?.find((m) => m.sequence_number === seqNum)
      if (hit) return hit
    }

    const fallbackUrl = `${base}/topics/${topicPath}/messages?limit=25&order=desc`
    const fallbackRes = await fetch(fallbackUrl, {
      headers: { Accept: 'application/json' },
    })
    if (fallbackRes.ok) {
      const data = (await fallbackRes.json()) as MirrorMessagesResponse
      const hit = data.messages?.find((m) => m.sequence_number === seqNum)
      if (hit) return hit
    }

    await sleep(2000)
  }
  return null
}

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  requireEnv('HEDERA_OPERATOR_KEY')
  const topicId = requireEnv('HEDERA_TOPIC_ID')
  const network = hederaNetwork()

  const hopId = `verify-${Math.floor(Date.now() / 1000)}`
  const entry: TransactionEntry = {
    type: 'earn',
    hopId,
    timestamp: new Date().toISOString(),
    agentId: operatorId,
    amount: 0,
    hbar: '0.00000000',
    counterparty: operatorId,
  }

  console.log(`Writing test entry hopId=${hopId}…`)
  const sequence = await writeLedgerEntry(entry)
  console.log(`Consensus sequence: ${sequence}`)

  const mirrorMsg = await fetchMessageBySequence(topicId, sequence)
  if (!mirrorMsg) {
    throw new Error(
      `Message sequence ${sequence} did not appear on mirror within timeout`
    )
  }

  const decoded = Buffer.from(mirrorMsg.message, 'base64').toString('utf8')
  const parsed = JSON.parse(decoded) as { hopId?: string }
  if (parsed.hopId !== hopId) {
    throw new Error(
      `hopId mismatch: expected ${hopId}, got ${parsed.hopId ?? '(missing)'}`
    )
  }

  const hashscan = hashscanBase(network)
  console.log('\nPASS  Hedera Step 1\n')
  console.log(`Account  ${operatorId}`)
  console.log(`Topic    ${topicId}`)
  console.log(`Seq      ${sequence}`)
  console.log(`hopId    ${hopId}\n`)
  console.log(`HashScan account  ${hashscan}/account/${operatorId}`)
  console.log(`HashScan topic    ${hashscan}/topic/${topicId}`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  Hedera Step 1\n${msg}`)
  process.exit(1)
})