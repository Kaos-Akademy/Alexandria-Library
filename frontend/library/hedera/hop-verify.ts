/**
 * Live end-to-end hop via Hedera x402 exact scheme.
 *
 * Usage (from frontend/library):
 *   npm run hop:verify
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

const HOP_VERIFY_BOOK = 'Pride and Prejudice'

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
  const { handleHop } = await import('../app/api/hop/handleHop.js')
  const { createHopDeps } = await import('../app/api/hop/wire.js')

  const topicId = requireEnv('HEDERA_TOPIC_ID')
  const network = hederaNetwork()

  if (!fs.existsSync(stagingPath)) {
    throw new Error(
      'Missing hedera/.staging-account.json — fund staging via prior pay-verify path'
    )
  }
  const staging = JSON.parse(
    fs.readFileSync(stagingPath, 'utf8')
  ) as StagingFile

  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  await ensureStagingFunded(
    operatorId,
    staging.accountId,
    hopPriceTinybars()
  )

  const deps = createHopDeps('https://alexandria-library/api/hop/hop-verify')
  const hopId = `hop-verify-${Math.floor(Date.now() / 1000)}`

  const seqBefore = await getLatestTopicSequence(topicId)

  const unpaid = await handleHop(
    { corpus: 'book', hopId, bookTitle: HOP_VERIFY_BOOK },
    deps
  )
  if (unpaid.status !== 402) {
    throw new Error(`expected 402, got ${unpaid.status}`)
  }
  if (unpaid.status === 402) {
    const a = unpaid.body.accepts[0]
    if (a?.payTo !== requireEnv('HEDERA_OPERATOR_ID')) {
      throw new Error('402 payTo mismatch')
    }
    if (a?.scheme !== 'exact' || a?.network !== hederaCaip2Network()) {
      throw new Error('402 not Hedera x402 exact scheme')
    }
  }
  const seqAfter402 = await getLatestTopicSequence(topicId)
  if (seqAfter402 !== seqBefore) {
    throw new Error('topic sequence changed on unpaid hop')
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

  if (unpaid.status !== 402) throw new Error('unreachable')
  const paymentPayload = await http.createPaymentPayload(unpaid.body)
  const paymentHeader = encodePaymentSignatureHeader(paymentPayload)

  const paid = await handleHop(
    { corpus: 'book', hopId, bookTitle: HOP_VERIFY_BOOK },
    deps,
    { paymentHeader }
  )
  if (paid.status !== 200) {
    throw new Error(`expected 200, got ${paid.status}: ${JSON.stringify(paid.body)}`)
  }
  if (paid.status === 200) {
    if (!paid.body.passage?.trim()) throw new Error('empty passage')
    if (paid.body.citation.documentId !== HOP_VERIFY_BOOK) {
      throw new Error('citation documentId mismatch')
    }
  }

  const earnSeq =
    paid.status === 200 ? Number(paid.body.earnSequence) : 0
  const spendSeq =
    paid.status === 200 ? Number(paid.body.spendSequence) : 0
  if (earnSeq + 1 !== spendSeq) {
    throw new Error('earn/spend sequences are not consecutive')
  }

  const base = mirrorApiBase(network)
  const topicPath = encodeURIComponent(topicId)
  const earnMsg = await fetchMirrorMessage(base, topicPath, earnSeq)
  const spendMsg = await fetchMirrorMessage(base, topicPath, spendSeq)

  const earn = JSON.parse(
    Buffer.from(earnMsg.message, 'base64').toString('utf8')
  ) as { type: string; hopId: string; amount: number }
  const spend = JSON.parse(
    Buffer.from(spendMsg.message, 'base64').toString('utf8')
  ) as { type: string; hopId: string; amount: number; counterparty: string }

  const payee = hopInferencePayeeAccountId()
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

  const inferenceTransactionId =
    paid.status === 200 ? paid.body.inferenceTransactionId : ''
  if (!inferenceTransactionId) {
    throw new Error('missing inferenceTransactionId on paid hop')
  }
  await waitForInferenceTransactionOnMirror({
    inferenceTransactionId,
    operatorId,
    payeeAccountId: payee,
    tinybars: hopInferenceCostTinybars(),
  })

  const settlementTransactionId =
    paid.status === 200 ? paid.body.settlementTransactionId : ''
  if (!settlementTransactionId) {
    throw new Error('missing settlementTransactionId on paid hop')
  }

  const replay = await handleHop(
    {
      corpus: 'book',
      hopId,
      bookTitle: HOP_VERIFY_BOOK,
      settledTransactionId: settlementTransactionId,
    },
    deps
  )
  if (replay.status !== 409) {
    throw new Error(`expected 409 on replay, got ${replay.status}`)
  }

  const hashscan = hashscanBase(network)
  console.log('\nPASS  hop endpoint\n')
  console.log(`Book     ${HOP_VERIFY_BOOK}`)
  console.log(`Hop id   ${hopId}`)
  console.log(`HashScan ${hashscan}/topic/${topicId}`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  hop endpoint\n${msg}`)
  process.exit(1)
})