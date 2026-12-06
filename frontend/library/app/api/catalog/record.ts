import type { PaymentRequired } from '@x402/core/types'
import {
  runPaidGate,
  validateJobId,
  type PaidGateDeps,
} from './paidGate'
import { writeCatalogLedger } from './ledgerWrite'
import {
  lookupDocumentMeta,
  peerTitles,
} from './convexCatalog'
import {
  fetchPaperCitationGraph,
  fetchPaperDocument,
  hydrateCitationNeighbors,
} from '@/flow/paperActions'
import type { RecordSuccessBody } from './types'

export type RecordRequestBody = {
  jobId: string
  paperId: string
  settledTransactionId?: string
}

export type RecordDeps = PaidGateDeps & {
  operatorId: string
  inferencePayeeAccountId: string
  inferenceCostTinybars: number
  writeLedgerPair: Parameters<typeof writeCatalogLedger>[0]
  loadRecord: (paperId: string) => Promise<RecordSuccessBody['paper'] | null>
  loadCitations: (paperId: string) => Promise<RecordSuccessBody['citations']>
}

export type RecordResult =
  | { status: 400; body: { error: string } }
  | { status: 402; body: PaymentRequired }
  | { status: 404; body: { paid: true; transactionId: string; jobId: string } }
  | { status: 409; body: { jobId: string; alreadyDelivered: true } }
  | { status: 200; body: RecordSuccessBody & { settlementTransactionId: string } }

export function validateRecordBody(
  body: RecordRequestBody
): { ok: true } | { ok: false; error: string } {
  const job = validateJobId(body.jobId)
  if (!job.ok) return { ok: false, error: job.error }
  if (!body.paperId?.trim()) {
    return { ok: false, error: 'paperId is required' }
  }
  return { ok: true }
}

export async function defaultLoadRecord(
  paperId: string
): Promise<RecordSuccessBody['paper'] | null> {
  const fromConvex = await lookupDocumentMeta(paperId)
  if (fromConvex) {
    return {
      docId: fromConvex.docId,
      title: fromConvex.title,
      contentType: fromConvex.contentType,
      txId: fromConvex.txId,
      authors: fromConvex.authors,
      year: fromConvex.year,
      summary: fromConvex.summary,
      keywords: fromConvex.keywords,
    }
  }
  const doc = await fetchPaperDocument(paperId)
  if (!doc) return null
  return {
    docId: doc.id,
    title: doc.title,
    contentType: doc.contentType,
    txId: null,
    authors: doc.authors,
    year: doc.year,
    summary: doc.summary,
    keywords: doc.keywords,
  }
}

export async function defaultLoadCitations(
  paperId: string
): Promise<RecordSuccessBody['citations']> {
  const convexMeta = await lookupDocumentMeta(paperId)
  if (convexMeta) {
    const peerIds = [
      ...convexMeta.cites.map((c) => c.peerId),
      ...convexMeta.citedBy.map((c) => c.peerId),
    ]
    const titles = await peerTitles(peerIds)
    const cites = convexMeta.cites.map((c) => ({
      direction: 'cites' as const,
      peerId: c.peerId,
      peerTitle: c.peerInCatalog ? titles.get(c.peerId) ?? null : null,
      edge: {
        fromId: paperId,
        toId: c.peerId,
        txId: c.txId,
      },
    }))
    const citedBy = convexMeta.citedBy.map((c) => ({
      direction: 'citedBy' as const,
      peerId: c.peerId,
      peerTitle: c.peerInCatalog ? titles.get(c.peerId) ?? null : null,
      edge: {
        fromId: c.peerId,
        toId: paperId,
        txId: c.txId,
      },
    }))
    return [...cites, ...citedBy]
  }

  const graph = await fetchPaperCitationGraph(paperId, 1)
  if (!graph) return []
  const citeIds = graph.depth[0] ?? graph.cites
  const citedByIds = graph.citedBy
  const neighbors = await hydrateCitationNeighbors([...citeIds, ...citedByIds])
  const cites = citeIds.map((peerId) => {
    const n = neighbors.get(peerId)
    return {
      direction: 'cites' as const,
      peerId,
      peerTitle: n?.inArchive ? n.title ?? null : null,
      edge: { fromId: paperId, toId: peerId, txId: null },
    }
  })
  const citedBy = citedByIds.map((peerId) => {
    const n = neighbors.get(peerId)
    return {
      direction: 'citedBy' as const,
      peerId,
      peerTitle: n?.inArchive ? n.title ?? null : null,
      edge: { fromId: peerId, toId: paperId, txId: null },
    }
  })
  return [...cites, ...citedBy]
}

export async function handleRecord(
  body: RecordRequestBody,
  deps: RecordDeps,
  context?: { paymentHeader?: string | null }
): Promise<RecordResult> {
  const validation = validateRecordBody(body)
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

  const paperId = body.paperId.trim()
  const paper = await deps.loadRecord(paperId)
  if (!paper) {
    return {
      status: 404,
      body: {
        paid: true,
        transactionId: gate.transactionId,
        jobId: job.jobId,
      },
    }
  }

  const citations = await deps.loadCitations(paperId)
  const docIds = [
    paper.docId,
    ...citations.map((c) => c.peerId),
  ]

  const ledger = await writeCatalogLedger(deps.writeLedgerPair, {
    hopId: job.jobId,
    operatorId: gate.operatorId,
    inferencePayeeAccountId: gate.inferencePayeeAccountId,
    payerAccountId: gate.payerAccountId,
    earnTinybars: gate.amountTinybars,
    inferenceCostTinybars: deps.inferenceCostTinybars,
    docIds,
    flowDocId: paper.docId,
    network: gate.network,
  })
  if (!ledger.ok) {
    const base = await deps.getPaymentRequired()
    return { status: 402, body: { ...base, error: ledger.reason } }
  }

  const sources = [
    {
      docId: paper.docId,
      title: paper.title,
      contentType: paper.contentType,
      txId: paper.txId,
    },
  ]

  return {
    status: 200,
    body: {
      paper,
      citations,
      earnSequence: ledger.earnSequence,
      spendSequence: ledger.spendSequence,
      settlementTransactionId: gate.transactionId,
      inferenceTransactionId: ledger.inferenceTransactionId,
      sources,
    },
  }
}