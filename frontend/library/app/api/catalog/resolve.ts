import type { PaymentRequired } from '@x402/core/types'
import {
  runPaidGate,
  validateJobId,
  type PaidGateDeps,
} from './paidGate'
import { writeCatalogLedger } from './ledgerWrite'
import { searchCatalogDocuments } from './convexCatalog'
import {
  fetchPaperDocument,
  fetchPaperIdsForKeywordSearch,
} from '@/flow/paperActions'
import type { ResolveHit } from './types'

export type ResolveRequestBody = {
  jobId: string
  query: string
  settledTransactionId?: string
}

export type ResolveDeps = PaidGateDeps & {
  operatorId: string
  inferencePayeeAccountId: string
  inferenceCostTinybars: number
  writeLedgerPair: Parameters<typeof writeCatalogLedger>[0]
  search: (query: string) => Promise<ResolveHit[]>
}

export type ResolveResult =
  | { status: 400; body: { error: string } }
  | { status: 402; body: PaymentRequired }
  | { status: 404; body: { paid: true; transactionId: string; jobId: string } }
  | { status: 409; body: { jobId: string; alreadyDelivered: true } }
  | {
      status: 200
      body: {
        query: string
        results: ResolveHit[]
        earnSequence: string
        spendSequence: string
        settlementTransactionId: string
        inferenceTransactionId: string | null
        sources: ResolveHit[]
      }
    }

export function validateResolveBody(
  body: ResolveRequestBody
): { ok: true } | { ok: false; error: string } {
  const job = validateJobId(body.jobId)
  if (!job.ok) return { ok: false, error: job.error }
  if (!body.query?.trim()) {
    return { ok: false, error: 'query is required' }
  }
  return { ok: true }
}

export async function defaultResolveSearch(query: string): Promise<ResolveHit[]> {
  const fromConvex = await searchCatalogDocuments(query, 10)
  if (fromConvex) return fromConvex

  const q = query.trim().toLowerCase()
  const tokens = [...new Set([q, ...q.split(/\s+/).filter(Boolean)])]
  const ids: string[] = []
  for (const token of tokens) {
    const chunk = await fetchPaperIdsForKeywordSearch(token, 10 - ids.length)
    for (const id of chunk) {
      if (!ids.includes(id)) ids.push(id)
    }
    if (ids.length >= 10) break
  }

  const hits: ResolveHit[] = []
  for (const id of ids.slice(0, 10)) {
    const doc = await fetchPaperDocument(id)
    if (!doc) continue
    hits.push({
      docId: doc.id,
      title: doc.title,
      contentType: doc.contentType,
      txId: null,
      authors: doc.authors,
      year: doc.year,
      summary: doc.summary || null,
    })
  }
  return hits
}

export async function handleResolve(
  body: ResolveRequestBody,
  deps: ResolveDeps,
  context?: { paymentHeader?: string | null }
): Promise<ResolveResult> {
  const validation = validateResolveBody(body)
  if (!validation.ok) {
    return { status: 400, body: { error: validation.error } }
  }

  const job = validateJobId(body.jobId)
  if (!job.ok) {
    return { status: 400, body: { error: job.error } }
  }

  const gate = await runPaidGate(deps, {
    jobId: job.jobId,
    paymentHeader: context?.paymentHeader,
    settledTransactionId: body.settledTransactionId,
  })
  if (!gate.ok) {
    if (gate.status === 402) return { status: 402, body: gate.body }
    return { status: 409, body: gate.body }
  }

  const results = await deps.search(body.query.trim())
  if (results.length === 0) {
    return {
      status: 404,
      body: {
        paid: true,
        transactionId: gate.transactionId,
        jobId: job.jobId,
      },
    }
  }

  const docIds = results.map((r) => r.docId)
  const ledger = await writeCatalogLedger(deps.writeLedgerPair, {
    hopId: job.jobId,
    operatorId: gate.operatorId,
    inferencePayeeAccountId: gate.inferencePayeeAccountId,
    payerAccountId: gate.payerAccountId,
    earnTinybars: gate.amountTinybars,
    inferenceCostTinybars: deps.inferenceCostTinybars,
    docIds,
    network: gate.network,
  })
  if (!ledger.ok) {
    const base = await deps.getPaymentRequired()
    return { status: 402, body: { ...base, error: ledger.reason } }
  }

  const sources: ResolveHit[] = results.map((r) => ({
    docId: r.docId,
    title: r.title,
    contentType: r.contentType,
    txId: r.txId,
    authors: r.authors,
    year: r.year,
    summary: r.summary,
  }))

  return {
    status: 200,
    body: {
      query: body.query.trim(),
      results,
      earnSequence: ledger.earnSequence,
      spendSequence: ledger.spendSequence,
      settlementTransactionId: gate.transactionId,
      inferenceTransactionId: ledger.inferenceTransactionId,
      sources,
    },
  }
}