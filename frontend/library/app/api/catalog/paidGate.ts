import type { PaymentRequired } from '@x402/core/types'

export const CATALOG_JOB_ID_MAX_BYTES = 100

export type PaidGateDeps = {
  getPaymentRequired: () => Promise<PaymentRequired>
  settlePayment: (
    paymentHeader: string
  ) => Promise<
    | { ok: true; transactionId: string; payer: string }
    | { ok: false; reason: string }
  >
  verifyMirror: (
    transactionId: string
  ) => Promise<
    | { ok: true; payment: { payerAccountId: string; amountTinybars: number } }
    | { ok: false; reason: string }
  >
  findEarn: (jobId: string) => Promise<unknown | null>
}

export type PaidGatePaidMiss = {
  paid: true
  transactionId: string
  jobId: string
}

export type RunPaidGateResult =
  | { ok: false; status: 402; body: PaymentRequired }
  | { ok: false; status: 409; body: { jobId: string; alreadyDelivered: true } }
  | {
      ok: true
      transactionId: string
      payerAccountId: string
      amountTinybars: number
      jobId: string
    }

function jobIdByteLength(jobId: string): number {
  return Buffer.byteLength(jobId, 'utf8')
}

export function validateJobId(
  jobId: string | undefined
): { ok: true; jobId: string } | { ok: false; error: string } {
  const trimmed = jobId?.trim()
  if (!trimmed) {
    return { ok: false, error: 'jobId is required' }
  }
  if (jobIdByteLength(trimmed) > CATALOG_JOB_ID_MAX_BYTES) {
    return { ok: false, error: 'jobId exceeds 100 bytes' }
  }
  return { ok: true, jobId: trimmed }
}

async function paymentRequired402(
  deps: PaidGateDeps,
  error?: string
): Promise<RunPaidGateResult> {
  const base = await deps.getPaymentRequired()
  return {
    ok: false,
    status: 402,
    body: error ? { ...base, error } : base,
  }
}

export async function runPaidGate(
  deps: PaidGateDeps,
  input: {
    jobId: string
    paymentHeader?: string | null
    settledTransactionId?: string
  }
): Promise<RunPaidGateResult> {
  const { jobId } = input
  const paymentHeader = input.paymentHeader?.trim()
  const settledTransactionId = input.settledTransactionId?.trim()

  let transactionId: string

  if (paymentHeader) {
    const settled = await deps.settlePayment(paymentHeader)
    if (!settled.ok) {
      return paymentRequired402(deps, settled.reason)
    }
    transactionId = settled.transactionId
  } else if (settledTransactionId) {
    transactionId = settledTransactionId
  } else {
    return paymentRequired402(deps)
  }

  const verified = await deps.verifyMirror(transactionId)
  if (!verified.ok) {
    return paymentRequired402(deps, verified.reason)
  }

  const existing = await deps.findEarn(jobId)
  if (existing) {
    return {
      ok: false,
      status: 409,
      body: { jobId, alreadyDelivered: true },
    }
  }

  return {
    ok: true,
    transactionId,
    payerAccountId: verified.payment.payerAccountId,
    amountTinybars: verified.payment.amountTinybars,
    jobId,
  }
}