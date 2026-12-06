/**
 * One-time HCS topic setup for the Alexandria ledger.
 *
 * Usage (from frontend/library):
 *   npm run hedera:setup
 *
 * Requires HEDERA_OPERATOR_ID and HEDERA_OPERATOR_KEY in .env.local.
 */
import {
  Status,
  TopicCreateTransaction,
} from '@hiero-ledger/sdk'
import {
  hederaNetwork,
  loadLibraryEnv,
  mirrorGet,
  parseOperatorPrivateKey,
  requireEnv,
} from './env.js'
import { createHederaClient } from './profiles.js'

loadLibraryEnv()

type MirrorTopic = {
  submit_key?: unknown | null
}

async function assertAccountExists(accountId: string): Promise<void> {
  const res = await mirrorGet(`/accounts/${encodeURIComponent(accountId)}`)
  if (res.status === 404) {
    throw new Error(`Account not found on mirror: ${accountId}`)
  }
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Mirror account check failed (${res.status}): ${body}`)
  }
}

async function fetchTopic(topicId: string): Promise<MirrorTopic | null> {
  const res = await mirrorGet(`/topics/${encodeURIComponent(topicId)}`)
  if (res.status === 404) return null
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Mirror topic check failed (${res.status}): ${body}`)
  }
  return (await res.json()) as MirrorTopic
}

function topicHasSubmitKey(topic: MirrorTopic): boolean {
  return topic.submit_key != null
}

async function createPrivateLedgerTopic(): Promise<string> {
  const operatorKey = parseOperatorPrivateKey(requireEnv('HEDERA_OPERATOR_KEY'))
  const client = createHederaClient()
  try {
    console.log(
      'Creating HCS topic with submit key (memo: alexandria-library-ledger)…'
    )
    const tx = await new TopicCreateTransaction()
      .setTopicMemo('alexandria-library-ledger')
      .setSubmitKey(operatorKey.publicKey)
      .execute(client)
    const receipt = await tx.getReceipt(client)
    if (receipt.status !== Status.Success || !receipt.topicId) {
      throw new Error(
        `TopicCreateTransaction failed: ${receipt.status.toString() ?? receipt.status}`
      )
    }
    return receipt.topicId.toString()
  } finally {
    client.close()
  }
}

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  requireEnv('HEDERA_OPERATOR_KEY')
  const network = hederaNetwork()

  console.log(`Network: Hedera ${network}`)
  console.log(`Validating operator account ${operatorId}…`)
  await assertAccountExists(operatorId)

  const existingTopic = process.env.HEDERA_TOPIC_ID?.trim()
  if (existingTopic) {
    const topic = await fetchTopic(existingTopic)
    if (topic && topicHasSubmitKey(topic)) {
      console.log(`Topic ${existingTopic} has a submit key — ledger is ready.`)
      return
    }
    if (topic) {
      console.warn(
        `Topic ${existingTopic} is public (no submit key). Creating a new private topic.`
      )
    } else {
      console.warn(
        `HEDERA_TOPIC_ID=${existingTopic} not found on mirror — creating a new topic.`
      )
    }
  }

  const topicId = await createPrivateLedgerTopic()
  console.log(`\nTopic created: ${topicId}`)
  console.log('\nAdd to .env.local:')
  console.log(`HEDERA_TOPIC_ID=${topicId}`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nhedera:setup failed: ${msg}`)
  process.exit(1)
})