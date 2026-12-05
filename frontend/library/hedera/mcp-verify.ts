/**
 * Live MCP tool path (same hop deps as /api/mcp).
 *
 * Usage (from frontend/library):
 *   npm run mcp:verify
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrivateKey } from '@hiero-ledger/sdk'
import { x402Client } from '@x402/core/client'
import { encodePaymentSignatureHeader, x402HTTPClient } from '@x402/core/http'
import { createClientHederaSigner } from '@x402/hedera'
import { ExactHederaScheme } from '@x402/hedera/exact/client'
import {
  hashscanBase,
  hederaNetwork,
  loadLibraryEnv,
  mirrorApiBase,
  requireEnv,
} from './env.js'
import { waitForInferenceTransactionOnMirror } from './inference-mirror.js'
import {
  hopInferenceCostTinybars,
  hopInferencePayeeAccountId,
  hopPriceTinybars,
} from './payment.js'
import { getLatestTopicSequence } from './topic.js'
import { hederaCaip2Network } from './x402.js'
import { ensureStagingFunded } from './staging-fund.js'

loadLibraryEnv()

const VERIFY_BOOK = 'Pride and Prejudice'

const stagingPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '.staging-account.json'
)

type StagingFile = { accountId: string; privateKey: string }

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

async function fetchMirrorMessage(
  base: string,
  topicPath: string,
  sequence: number
): Promise<{ message: string }> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const url = `${base}/topics/${topicPath}/messages?sequencenumber=${sequence}&limit=1&order=asc`
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as {
        messages?: { message: string; sequence_number: number }[]
      }
      const hit = data.messages?.find((m) => m.sequence_number === sequence)
      if (hit) return hit
    }
    await sleep(2000)
  }
  throw new Error(`message ${sequence} not found`)
}

async function main(): Promise<void> {
  const { invokeGetSourcedPassage } = await import(
    '../app/api/mcp/invokeGetSourcedPassage.js'
  )
  const { createHopDeps, MCP_RESOURCE_URL } = await import(
    '../app/api/hop/wire.js'
  )

  const topicId = requireEnv('HEDERA_TOPIC_ID')
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const payee = hopInferencePayeeAccountId()
  const inferenceTinybars = hopInferenceCostTinybars()

  if (!fs.existsSync(stagingPath)) {
    throw new Error('Missing hedera/.staging-account.json')
  }
  const staging = JSON.parse(
    fs.readFileSync(stagingPath, 'utf8')
  ) as StagingFile

  await ensureStagingFunded(operatorId, staging.accountId, hopPriceTinybars())

  const deps = createHopDeps(MCP_RESOURCE_URL)
  const hopId = `mcp-verify-${Math.floor(Date.now() / 1000)}`

  const seqBefore = await getLatestTopicSequence(topicId)

  const unpaid = await invokeGetSourcedPassage(
    { corpus: 'book', hopId, bookTitle: VERIFY_BOOK },
    deps
  )
  if (unpaid.ok || unpaid.kind !== 'payment_required') {
    throw new Error(`expected payment_required, got ${JSON.stringify(unpaid)}`)
  }
  const accept = (unpaid.paymentRequired.accepts as { payTo?: string; scheme?: string; network?: string }[])[0]
  if (accept?.payTo !== operatorId) throw new Error('402 payTo mismatch')
  if (accept?.scheme !== 'exact' || accept?.network !== hederaCaip2Network()) {
    throw new Error('402 not Hedera x402 exact scheme')
  }

  const seqAfter402 = await getLatestTopicSequence(topicId)
  if (seqAfter402 !== seqBefore) {
    throw new Error('topic sequence changed on unpaid MCP')
  }

  const signer = createClientHederaSigner(
    staging.accountId,
    PrivateKey.fromStringECDSA(staging.privateKey),
    { network: hederaCaip2Network() }
  )
  const core = new x402Client()
    .setSpendControls(false)
    .register('hedera:*', new ExactHederaScheme(signer))
  const http = new x402HTTPClient(core)

  const paymentPayload = await http.createPaymentPayload(
    unpaid.paymentRequired as import('@x402/core/types').PaymentRequired
  )
  const paymentHeader = encodePaymentSignatureHeader(paymentPayload)

  const paid = await invokeGetSourcedPassage(
    { corpus: 'book', hopId, bookTitle: VERIFY_BOOK },
    deps,
    { paymentHeader }
  )
  if (!paid.ok) {
    throw new Error(`expected success, got ${JSON.stringify(paid)}`)
  }
  if (!paid.structured.passage?.trim()) throw new Error('empty passage')

  const earnSeq = Number(paid.structured.earnSequence)
  const spendSeq = Number(paid.structured.spendSequence)
  if (earnSeq + 1 !== spendSeq) {
    throw new Error('earn/spend sequences are not consecutive')
  }

  const base = mirrorApiBase(hederaNetwork())
  const topicPath = encodeURIComponent(topicId)
  const earnMsg = await fetchMirrorMessage(base, topicPath, earnSeq)
  const spendMsg = await fetchMirrorMessage(base, topicPath, spendSeq)

  const earn = JSON.parse(
    Buffer.from(earnMsg.message, 'base64').toString('utf8')
  ) as { type: string; hopId: string; amount: number }
  const spend = JSON.parse(
    Buffer.from(spendMsg.message, 'base64').toString('utf8')
  ) as { type: string; hopId: string; amount: number; counterparty: string }

  if (earn.type !== 'earn' || earn.hopId !== hopId) {
    throw new Error('earn message mismatch')
  }
  if (spend.type !== 'spend' || spend.hopId !== hopId) {
    throw new Error('spend message mismatch')
  }
  if (spend.counterparty !== payee) {
    throw new Error('spend counterparty must be inference payee')
  }
  if (earn.amount <= spend.amount) {
    throw new Error('earn must exceed spend tinybars')
  }

  await waitForInferenceTransactionOnMirror({
    inferenceTransactionId: paid.structured.inferenceTransactionId,
    operatorId,
    payeeAccountId: payee,
    tinybars: inferenceTinybars,
  })

  const replay = await invokeGetSourcedPassage(
    {
      corpus: 'book',
      hopId,
      bookTitle: VERIFY_BOOK,
      settledTransactionId: paid.structured.settlementTransactionId,
    },
    deps
  )
  if (replay.ok || replay.kind !== 'client_error' || replay.status !== 409) {
    throw new Error(`expected 409 on replay, got ${JSON.stringify(replay)}`)
  }

  const hashscan = hashscanBase(hederaNetwork())
  console.log('\nPASS  mcp\n')
  console.log(`Book     ${VERIFY_BOOK}`)
  console.log(`Hop id   ${hopId}`)
  console.log(`HashScan ${hashscan}/topic/${topicId}`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  mcp\n${msg}`)
  process.exit(1)
})