import {
  Client,
  Status,
  TopicId,
  TopicMessageSubmitTransaction,
} from '@hiero-ledger/sdk'
import { createHederaClient, getHederaProfile } from './profiles.js'
import type { HederaNet } from './env.js'

export const HCS_MESSAGE_MAX_BYTES = 1024

export type LedgerEntryType = 'earn' | 'spend' | 'hypothesis' | 'outcome'

export interface BaseLedgerEntry {
  type: LedgerEntryType
  hopId: string
  timestamp: string
  agentId: string
}

export interface TransactionEntry extends BaseLedgerEntry {
  type: 'earn' | 'spend'
  amount: number
  hbar: string
  counterparty: string
  flowDocId?: string
  docIds?: string[]
}

export interface HypothesisEntry extends BaseLedgerEntry {
  type: 'hypothesis'
  strategyId: string
  paperId?: string
  prediction: string
  deadline: string
  maxSpendHBAR: string
}

export interface OutcomeEntry extends BaseLedgerEntry {
  type: 'outcome'
  strategyId: string
  result: 'win' | 'loss' | 'neutral'
  profit: string
  savedPrivately: boolean
}

export type LedgerEntry =
  | TransactionEntry
  | HypothesisEntry
  | OutcomeEntry

async function submitOne(
  client: Client,
  topicId: string,
  entry: LedgerEntry
): Promise<string> {
  const json = JSON.stringify(entry)
  const bytes = Buffer.byteLength(json, 'utf8')
  if (bytes > HCS_MESSAGE_MAX_BYTES) {
    throw new Error(
      `HCS message exceeds ${HCS_MESSAGE_MAX_BYTES} bytes (got ${bytes})`
    )
  }

  const tx = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicId))
    .setMessage(json)
    .execute(client)

  const receipt = await tx.getReceipt(client)
  if (receipt.status !== Status.Success) {
    throw new Error(
      `HCS submit failed: ${receipt.status.toString() ?? receipt.status}`
    )
  }
  const seq = receipt.topicSequenceNumber
  if (seq == null) {
    throw new Error('HCS submit succeeded but topicSequenceNumber is missing')
  }
  return seq.toString()
}

/**
 * Submits a JSON ledger entry to the shared HCS topic.
 * @returns Topic sequence number as a string.
 */
export async function writeLedgerEntry(
  entry: LedgerEntry,
  network?: HederaNet
): Promise<string> {
  const topicId = network
    ? getHederaProfile(network).topicId
    : process.env.HEDERA_TOPIC_ID?.trim()
  if (!topicId) {
    throw new Error(
      'Missing HEDERA_TOPIC_ID — run npm run hedera:setup and add the topic to .env.local'
    )
  }

  const client = createHederaClient(network)
  try {
    return await submitOne(client, topicId, entry)
  } finally {
    client.close()
  }
}

/** Submit earn then spend on one Hedera client (one connection per hop). */
export async function writeLedgerEntryPair(
  earn: TransactionEntry,
  spend: TransactionEntry,
  network?: HederaNet
): Promise<{ earnSequence: string; spendSequence: string }> {
  const topicId = network
    ? getHederaProfile(network).topicId
    : process.env.HEDERA_TOPIC_ID?.trim()
  if (!topicId) {
    throw new Error(
      'Missing HEDERA_TOPIC_ID — run npm run hedera:setup and add the topic to .env.local'
    )
  }

  const client = createHederaClient(network)
  try {
    const earnSequence = await submitOne(client, topicId, earn)
    const spendSequence = await submitOne(client, topicId, spend)
    return { earnSequence, spendSequence }
  } finally {
    client.close()
  }
}