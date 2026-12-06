import type { PaymentRequired } from '@x402/core/types'
import { z } from 'zod'
import {
  runPaidGate,
  validateJobId,
  type PaidGateDeps,
} from './paidGate'
import { writeCatalogLedger } from './ledgerWrite'
import { resolveTopDocuments, type OpenedDocument } from './retrieval'
import type { CheckClaimSuccessBody, CheckClaimVerdict } from './types'

export type CheckClaimRequestBody = {
  jobId: string
  claim: string
  settledTransactionId?: string
}

export type CheckClaimDeps = PaidGateDeps & {
  operatorId: string
  inferencePayeeAccountId: string
  inferenceCostTinybars: number
  payInference: (
    hopId: string,
    network?: import('../../../hedera/env').HederaNet
  ) => Promise<
    | { ok: true; transactionId: string }
    | { ok: false; reason: string }
  >
  writeLedgerPair: Parameters<typeof writeCatalogLedger>[0]
  retrieve: (claim: string) => Promise<OpenedDocument[]>
  generate: (input: {
    claim: string
    documents: OpenedDocument[]
  }) => Promise<{
    verdict: CheckClaimVerdict
    rationale: string
    citedDocIds: string[]
  }>
}

export type CheckClaimResult =
  | { status: 400; body: { error: string } }
  | { status: 402; body: PaymentRequired }
  | { status: 404; body: { paid: true; transactionId: string; jobId: string } }
  | { status: 409; body: { jobId: string; alreadyDelivered: true } }
  | { status: 200; body: CheckClaimSuccessBody & { settlementTransactionId: string } }

export const checkClaimVerdictSchema = z.enum([
  'supported',
  'contradicted',
  'not_in_archive',
])

const checkClaimModelSchema = z.object({
  verdict: checkClaimVerdictSchema,
  rationale: z.string(),
  citedDocIds: z.array(z.string()),
})

export function validateCheckClaimBody(
  body: CheckClaimRequestBody
): { ok: true } | { ok: false; error: string } {
  const job = validateJobId(body.jobId)
  if (!job.ok) return { ok: false, error: job.error }
  if (!body.claim?.trim()) {
    return { ok: false, error: 'claim is required' }
  }
  return { ok: true }
}

export function assertCitationsInArchive(
  citedDocIds: string[],
  allowed: Set<string>
): boolean {
  return citedDocIds.every((id) => allowed.has(id))
}

export async function defaultCheckClaimRetrieve(
  claim: string
): Promise<OpenedDocument[]> {
  return resolveTopDocuments(claim, 3)
}

export async function handleCheckClaim(
  body: CheckClaimRequestBody,
  deps: CheckClaimDeps,
  context?: { paymentHeader?: string | null }
): Promise<CheckClaimResult> {
  const validation = validateCheckClaimBody(body)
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

  const documents = await deps.retrieve(body.claim.trim())
  if (documents.length === 0) {
    return {
      status: 404,
      body: {
        paid: true,
        transactionId: gate.transactionId,
        jobId: job.jobId,
      },
    }
  }

  const generated = await deps.generate({
    claim: body.claim.trim(),
    documents,
  })

  const allowed = new Set(documents.map((d) => d.docId))
  if (!assertCitationsInArchive(generated.citedDocIds, allowed)) {
    return {
      status: 400,
      body: { error: 'model cited a document that was not opened' },
    }
  }

  const docIds = documents.map((d) => d.docId)
  const ledger = await writeCatalogLedger(deps.writeLedgerPair, {
    hopId: job.jobId,
    operatorId: gate.operatorId,
    inferencePayeeAccountId: gate.inferencePayeeAccountId,
    payerAccountId: gate.payerAccountId,
    earnTinybars: gate.amountTinybars,
    inferenceCostTinybars: deps.inferenceCostTinybars,
    docIds,
    network: gate.network,
    payInference: deps.payInference,
  })
  if (!ledger.ok) {
    const base = await deps.getPaymentRequired()
    return { status: 402, body: { ...base, error: ledger.reason } }
  }

  return {
    status: 200,
    body: {
      claim: body.claim.trim(),
      verdict: generated.verdict,
      rationale: generated.rationale,
      citedDocIds: generated.citedDocIds,
      earnSequence: ledger.earnSequence,
      spendSequence: ledger.spendSequence,
      settlementTransactionId: gate.transactionId,
      inferenceTransactionId: ledger.inferenceTransactionId,
      sources: documents.map((d) => ({
        docId: d.docId,
        title: d.title,
        contentType: d.contentType,
        txId: d.txId,
      })),
    },
  }
}

export { checkClaimModelSchema }