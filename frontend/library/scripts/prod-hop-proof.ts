/**
 * One paid hop against production /api/hop (mainnet x402 + HCS + inference).
 *
 *   PROD_ORIGIN=https://www.alexandrialib.online npm run prod:hop-proof
 *
 * Creates a fresh mainnet payer account (not operator/payee), funds it from the
 * operator, pays production once, and verifies mirror + topic ledger.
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
} from '../hedera/env.js'
import { waitForInferenceTransactionOnMirror } from '../hedera/inference-mirror.js'
import {
  hopInferenceCostTinybars,
  hopInferencePayeeAccountId,
  hopPriceTinybars,
} from '../hedera/payment.js'
import { getLatestTopicSequence } from '../hedera/topic.js'
import { hederaCaip2Network } from '../hedera/x402.js'

loadLibraryEnv()

const ORIGIN = (
  process.env.PROD_ORIGIN?.trim() || 'https://www.alexandrialib.online'
).replace(/\/$/, '')

const HOP_VERIFY_BOOK = 'Pride and Prejudice'

type PaidHopBody = {
  passage?: string
  settlementTransactionId?: string
  inferenceTransactionId?: string
  earnSequence?: number
  spendSequence?: number
  citation?: { documentId?: string }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
  throw new Error(`message ${sequence} not found on mirror`)
}

const mainnetPayerPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../hedera/.mainnet-payer.json'
)

function loadMainnetPayer(): { accountId: string; privateKey: PrivateKey } {
  if (!fs.existsSync(mainnetPayerPath)) {
    throw new Error(
      'Missing hedera/.mainnet-payer.json — create a mainnet test payer and fund it before prod:hop-proof'
    )
  }
  const raw = JSON.parse(fs.readFileSync(mainnetPayerPath, 'utf8')) as {
    accountId: string
    privateKey: string
  }
  return {
    accountId: raw.accountId,
    privateKey: PrivateKey.fromStringECDSA(raw.privateKey),
  }
}

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const topicId = requireEnv('HEDERA_TOPIC_ID')
  const network = hederaNetwork()
  if (network !== 'mainnet') {
    throw new Error('prod-hop-proof requires HEDERA_NETWORK=mainnet for operator')
  }

  const payee = hopInferencePayeeAccountId()
  if (payee === operatorId) {
    throw new Error('HOP_INFERENCE_PAYEE must differ from operator for proof')
  }

  const { accountId: payerId, privateKey: payerKey } = loadMainnetPayer()
  if (payerId === operatorId || payerId === payee) {
    throw new Error('mainnet payer must not be operator or inference payee')
  }
  console.log(`Payer account ${payerId} (not operator/payee)`)

  const hopId = `prod-hop-proof-${Math.floor(Date.now() / 1000)}`
  const hopBody = { corpus: 'book', hopId, bookTitle: HOP_VERIFY_BOOK }

  const seqBefore = await getLatestTopicSequence(topicId)

  const unpaidRes = await fetch(`${ORIGIN}/api/hop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(hopBody),
  })
  if (unpaidRes.status !== 402) {
    throw new Error(`expected 402, got ${unpaidRes.status}`)
  }
  const paymentRequired = (await unpaidRes.json()) as {
    accepts?: { network?: string; payTo?: string }[]
  }
  const accept = paymentRequired.accepts?.[0]
  if (accept?.network !== hederaCaip2Network()) {
    throw new Error(`402 network mismatch: ${accept?.network}`)
  }
  if (accept?.payTo !== operatorId) {
    throw new Error(`402 payTo mismatch: ${accept?.payTo}`)
  }

  const signer = createClientHederaSigner(payerId, payerKey, {
    network: hederaCaip2Network(),
  })
  const http = new x402HTTPClient(
    new x402Client()
      .setSpendControls(false)
      .register('hedera:*', new ExactHederaScheme(signer))
  )
  const paymentPayload = await http.createPaymentPayload(paymentRequired)
  const paymentHeader = encodePaymentSignatureHeader(paymentPayload)

  const paidRes = await fetch(`${ORIGIN}/api/hop`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'PAYMENT-SIGNATURE': paymentHeader,
    },
    body: JSON.stringify(hopBody),
  })
  const paidBody = (await paidRes.json()) as PaidHopBody
  if (paidRes.status !== 200) {
    throw new Error(
      `expected 200, got ${paidRes.status}: ${JSON.stringify(paidBody)}`
    )
  }
  if (!paidBody.passage?.trim()) throw new Error('empty passage')
  if (paidBody.citation?.documentId !== HOP_VERIFY_BOOK) {
    throw new Error('citation documentId mismatch')
  }

  const earnSeq = Number(paidBody.earnSequence)
  const spendSeq = Number(paidBody.spendSequence)
  if (earnSeq + 1 !== spendSeq) {
    throw new Error('earn/spend sequences are not consecutive')
  }
  if (spendSeq <= seqBefore) {
    throw new Error('topic sequence did not advance')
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

  if (earn.type !== 'earn' || earn.hopId !== hopId) {
    throw new Error('earn message mismatch')
  }
  if (spend.type !== 'spend' || spend.hopId !== hopId) {
    throw new Error('spend message mismatch')
  }
  if (spend.counterparty !== payee) throw new Error('spend counterparty mismatch')
  if (earn.amount <= spend.amount) {
    throw new Error('earn must exceed spend tinybars')
  }

  const inferenceTransactionId = paidBody.inferenceTransactionId ?? ''
  const settlementTransactionId = paidBody.settlementTransactionId ?? ''
  if (!inferenceTransactionId || !settlementTransactionId) {
    throw new Error('missing settlement or inference tx id')
  }

  await waitForInferenceTransactionOnMirror({
    inferenceTransactionId,
    operatorId,
    payeeAccountId: payee,
    tinybars: hopInferenceCostTinybars(),
  })

  const hashscan = hashscanBase(network)
  console.log('\nPASS  prod-hop-proof\n')
  console.log(`Origin   ${ORIGIN}`)
  console.log(`Payer    ${payerId}`)
  console.log(`Hop id   ${hopId}`)
  console.log(`Settle   ${hashscan}/transaction/${settlementTransactionId}`)
  console.log(`Infer    ${hashscan}/transaction/${inferenceTransactionId}`)
  console.log(`Topic    ${hashscan}/topic/${topicId}`)
  console.log(`Price    ${hopPriceTinybars()} tinybars`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  prod-hop-proof\n${msg}`)
  process.exit(1)
})