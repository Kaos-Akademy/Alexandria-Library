import type { PaymentRequired } from '@x402/core/types'
import {
  hopInferenceCostTinybars,
  hopPriceTinybars,
  tinybarsToHbarString,
} from '../../../hedera/payment'
import type { TransactionEntry } from '../../../hedera/ledger'
import type { SourceReceipt } from '../catalog/types'
import { runPaidGate, type PaidGateDeps } from '../catalog/paidGate'

export const HOP_ID_MAX_BYTES = 100

export type HopCorpus = 'book' | 'paper'

export type HopRequestBody = {
  corpus: HopCorpus
  hopId: string
  bookTitle?: string
  chapterTitleOrIndex?: string
  paperId?: string
  sectionTitle?: string
  /** After a successful x402 settle, retry without paying again (e.g. corrected title). */
  settledTransactionId?: string
}

export type HopCitation = {
  title: string
  author: string
  documentId: string
}

export type HopSuccessBody = {
  passage: string
  citation: HopCitation
  flowDocId: string
  sources: SourceReceipt[]
  earnSequence: string
  spendSequence: string
  settlementTransactionId: string
  inferenceTransactionId: string
}

export type HopDeps = PaidGateDeps & {
  operatorId: string
  priceTinybars: number
  inferenceCostTinybars: number
  lookupDocumentTxId: (docId: string) => Promise<string | null>
  fetchBook: (
    bookTitle: string,
    chapterTitleOrIndex?: string
  ) => Promise<{ excerpt: string; author?: string; bookTitle: string } | null>
  fetchPaper: (
    paperId: string,
    sectionTitle?: string
  ) => Promise<{
    excerpt: string
    title: string
    authors: string[]
    paperId: string
    contentType: string
  } | null>
  generate: (input: {
    excerpt: string
    flowDocId: string
    author: string
    title: string
  }) => Promise<{ passage: string; citation: HopCitation }>
  payInference: (
    hopId: string,
    network?: import('../../../hedera/env').HederaNet
  ) => Promise<
    | { ok: true; transactionId: string }
    | { ok: false; reason: string }
  >
  inferencePayeeAccountId: string
  writeLedgerPair: (
    earn: TransactionEntry,
    spend: TransactionEntry,
    network?: import('../../../hedera/env').HederaNet
  ) => Promise<{ earnSequence: string; spendSequence: string }>
}

export type HopResult =
  | { status: 400; body: { error: string } }
  | { status: 402; body: PaymentRequired }
  | { status: 404; body: { paid: true; transactionId: string; hopId: string } }
  | { status: 409; body: { hopId: string; alreadyDelivered: true } }
  | { status: 200; body: HopSuccessBody }

function hopIdByteLength(hopId: string): number {
  return Buffer.byteLength(hopId, 'utf8')
}

export function validateHopBody(
  body: HopRequestBody
): { ok: true } | { ok: false; error: string } {
  if (!body.corpus || (body.corpus !== 'book' && body.corpus !== 'paper')) {
    return { ok: false, error: 'corpus must be book or paper' }
  }
  if (!body.hopId?.trim()) {
    return { ok: false, error: 'hopId is required' }
  }
  if (hopIdByteLength(body.hopId) > HOP_ID_MAX_BYTES) {
    return { ok: false, error: 'hopId exceeds 100 bytes' }
  }
  if (body.corpus === 'book' && !body.bookTitle?.trim()) {
    return { ok: false, error: 'bookTitle is required for book corpus' }
  }
  if (body.corpus === 'paper' && !body.paperId?.trim()) {
    return { ok: false, error: 'paperId is required for paper corpus' }
  }
  return { ok: true }
}

async function paymentRequired402(
  deps: HopDeps,
  error?: string
): Promise<HopResult> {
  const base = await deps.getPaymentRequired()
  return {
    status: 402,
    body: error ? { ...base, error } : base,
  }
}

export async function handleHop(
  body: HopRequestBody,
  deps: HopDeps,
  context?: { paymentHeader?: string | null }
): Promise<HopResult> {
  const validation = validateHopBody(body)
  if (!validation.ok) {
    return { status: 400, body: { error: validation.error } }
  }

  const { hopId } = body

  const gate = await runPaidGate(deps, {
    jobId: hopId,
    paymentHeader: context?.paymentHeader,
    settledTransactionId: body.settledTransactionId,
  })
  if (!gate.ok) {
    if (gate.status === 402) return { status: 402, body: gate.body }
    return {
      status: 409,
      body: { hopId: gate.body.jobId, alreadyDelivered: true },
    }
  }

  const { transactionId, payerAccountId: payer } = gate

  let excerpt: string
  let flowDocId: string
  let author: string
  let title: string
  let contentType: string

  if (body.corpus === 'book') {
    const book = await deps.fetchBook(
      body.bookTitle!.trim(),
      body.chapterTitleOrIndex?.trim()
    )
    if (!book) {
      return {
        status: 404,
        body: {
          paid: true,
          transactionId,
          hopId,
        },
      }
    }
    excerpt = book.excerpt
    flowDocId = book.bookTitle
    author = book.author ?? 'Unknown'
    title = book.bookTitle
    contentType = 'book'
  } else {
    const paper = await deps.fetchPaper(
      body.paperId!.trim(),
      body.sectionTitle?.trim()
    )
    if (!paper) {
      return {
        status: 404,
        body: {
          paid: true,
          transactionId,
          hopId,
        },
      }
    }
    excerpt = paper.excerpt
    flowDocId = paper.paperId
    author = paper.authors[0] ?? 'Unknown'
    title = paper.title
    contentType = paper.contentType
  }

  const txId = await deps.lookupDocumentTxId(flowDocId)

  const generated = await deps.generate({ excerpt, flowDocId, author, title })

  const inferencePaid = await deps.payInference(hopId, gate.network)
  if (!inferencePaid.ok) {
    return paymentRequired402(deps, inferencePaid.reason)
  }

  const now = new Date().toISOString()
  const earnTinybars = gate.amountTinybars

  const earnEntry: TransactionEntry = {
    type: 'earn',
    hopId,
    timestamp: now,
    agentId: gate.operatorId,
    amount: earnTinybars,
    hbar: tinybarsToHbarString(earnTinybars),
    counterparty: payer,
    flowDocId,
    docIds: [flowDocId],
  }

  const spendEntry: TransactionEntry = {
    type: 'spend',
    hopId,
    timestamp: now,
    agentId: gate.operatorId,
    amount: deps.inferenceCostTinybars,
    hbar: tinybarsToHbarString(deps.inferenceCostTinybars),
    counterparty: gate.inferencePayeeAccountId,
    flowDocId,
  }

  const { earnSequence, spendSequence } = await deps.writeLedgerPair(
    earnEntry,
    spendEntry,
    gate.network
  )

  return {
    status: 200,
    body: {
      passage: generated.passage,
      citation: generated.citation,
      flowDocId,
      earnSequence,
      spendSequence,
      settlementTransactionId: transactionId,
      inferenceTransactionId: inferencePaid.transactionId,
      sources: [
        {
          docId: flowDocId,
          title,
          contentType,
          txId,
        },
      ],
    },
  }
}

export function defaultHopPricing(): {
  priceTinybars: number
  inferenceCostTinybars: number
} {
  const priceTinybars = hopPriceTinybars()
  const inferenceCostTinybars = hopInferenceCostTinybars()
  if (inferenceCostTinybars >= priceTinybars) {
    throw new Error(
      'HOP_INFERENCE_COST_HBAR must be strictly below HOP_PRICE_HBAR'
    )
  }
  return { priceTinybars, inferenceCostTinybars }
}