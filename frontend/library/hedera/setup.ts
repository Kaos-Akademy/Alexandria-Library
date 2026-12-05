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
  createHederaClient,
  hederaNetwork,
  loadLibraryEnv,
  mirrorGet,
  requireEnv,
} from './env.js'

loadLibraryEnv()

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

async function assertTopicExists(topicId: string): Promise<boolean> {
  const res = await mirrorGet(`/topics/${encodeURIComponent(topicId)}`)
  if (res.status === 404) return false
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Mirror topic check failed (${res.status}): ${body}`)
  }
  return true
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
    const ok = await assertTopicExists(existingTopic)
    if (ok) {
      console.log(`Topic already exists: ${existingTopic}`)
      console.log('\nHEDERA_TOPIC_ID is set — no new topic created.')
      return
    }
    console.warn(
      `HEDERA_TOPIC_ID=${existingTopic} not found on mirror — creating a new topic.`
    )
  }

  const client = createHederaClient()
  try {
    console.log('Creating public HCS topic (memo: alexandria-library-ledger)…')
    const tx = await new TopicCreateTransaction()
      .setTopicMemo('alexandria-library-ledger')
      .execute(client)
    const receipt = await tx.getReceipt(client)
    if (receipt.status !== Status.Success || !receipt.topicId) {
      throw new Error(
        `TopicCreateTransaction failed: ${receipt.status.toString() ?? receipt.status}`
      )
    }
    const topicId = receipt.topicId.toString()
    console.log(`\nTopic created: ${topicId}`)
    console.log('\nAdd to .env.local:')
    console.log(`HEDERA_TOPIC_ID=${topicId}`)
  } finally {
    client.close()
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nhedera:setup failed: ${msg}`)
  process.exit(1)
})