import type { TransactionEntry } from './ledger.js'
import { hederaNetwork, mirrorApiBase, mirrorGet } from './env.js'

export const TINYBARS_PER_HBAR = 100_000_000

export const NETWORK_FEE_ACCOUNTS = new Set([
  '0.0.98',
  '0.0.800',
  '0.0.801',
  '0.0.802',
])

export type MirrorTransfer = {
  account: string
  amount: number
}

export type MirrorTransaction = {
  result?: string
  name?: string
  memo_base64?: string
  transfers?: MirrorTransfer[]
}

export type AssessPaymentInput = {
  operatorId: string
  minTinybars: number
}

export type AssessPaymentOk = {
  ok: true
  payerAccountId: string
  amountTinybars: number
}

export type AssessPaymentFail = {
  ok: false
  reason:
    | 'not_success'
    | 'not_transfer'
    | 'no_credit'
    | 'underpaid'
    | 'no_payer'
}

export type AssessPaymentResult = AssessPaymentOk | AssessPaymentFail

export function hbarToTinybars(hbar: number): number {
  return Math.round(hbar * TINYBARS_PER_HBAR)
}

export function tinybarsToHbarString(tinybars: number): string {
  const whole = tinybars / TINYBARS_PER_HBAR
  return whole.toFixed(8)
}

export function hopPriceTinybars(): number {
  const raw = process.env.HOP_PRICE_HBAR?.trim()
  const hbar = raw ? Number(raw) : 1
  if (!Number.isFinite(hbar) || hbar <= 0) {
    throw new Error('HOP_PRICE_HBAR must be a positive number')
  }
  return hbarToTinybars(hbar)
}

export function hopInferenceCostTinybars(): number {
  const raw = process.env.HOP_INFERENCE_COST_HBAR?.trim()
  const hbar = raw ? Number(raw) : 0.1
  if (!Number.isFinite(hbar) || hbar <= 0) {
    throw new Error('HOP_INFERENCE_COST_HBAR must be a positive number')
  }
  return hbarToTinybars(hbar)
}

/** Account that receives on-chain HBAR for model inference (defaults to operator). */
export function hopInferencePayeeAccountId(): string {
  const explicit = process.env.HOP_INFERENCE_PAYEE?.trim()
  if (explicit) return explicit
  const operator = process.env.HEDERA_OPERATOR_ID?.trim()
  if (operator) return operator
  throw new Error(
    'Missing HOP_INFERENCE_PAYEE or HEDERA_OPERATOR_ID — set in frontend/library/.env.local'
  )
}

/** Normalize Hedera transaction id for mirror REST path segment. */
export function normalizeTransactionId(txId: string): string {
  const trimmed = txId.trim()
  const at = trimmed.indexOf('@')
  if (at > 0) {
    const account = trimmed.slice(0, at)
    const rest = trimmed.slice(at + 1)
    const dot = rest.indexOf('.')
    if (dot < 0) return trimmed.replace('@', '-')
    const seconds = rest.slice(0, dot)
    const nanos = rest.slice(dot + 1)
    return `${account}-${seconds}-${nanos}`
  }
  return trimmed
}

/** Mirror REST path for a user-submitted transaction (nonce=0). */
export function mirrorTransactionQueryPath(txId: string): string {
  const pathId = encodeURIComponent(normalizeTransactionId(txId))
  return `/transactions/${pathId}?nonce=0`
}

function isNetworkFeeAccount(account: string): boolean {
  return NETWORK_FEE_ACCOUNTS.has(account)
}

function findPayerAccountId(transfers: MirrorTransfer[]): string | null {
  const debits = transfers.filter(
    (t) => t.amount < 0 && !isNetworkFeeAccount(t.account)
  )
  if (debits.length === 0) return null
  let best = debits[0]
  for (const d of debits) {
    if (Math.abs(d.amount) > Math.abs(best.amount)) best = d
  }
  return best.account
}

/**
 * Pure check of one mirror CRYPTOTRANSFER record (post-x402 settlement).
 */
export function assessPayment(
  tx: MirrorTransaction,
  input: AssessPaymentInput
): AssessPaymentResult {
  if (tx.result !== 'SUCCESS') {
    return { ok: false, reason: 'not_success' }
  }
  if (tx.name !== 'CRYPTOTRANSFER') {
    return { ok: false, reason: 'not_transfer' }
  }

  const transfers = tx.transfers ?? []
  const payerAccountId = findPayerAccountId(transfers)
  if (!payerAccountId) {
    return { ok: false, reason: 'no_payer' }
  }

  let payerDebit = 0
  for (const t of transfers) {
    if (t.account === payerAccountId && t.amount < 0) {
      payerDebit += -t.amount
    }
  }
  if (payerDebit < input.minTinybars) {
    return { ok: false, reason: 'underpaid' }
  }

  const credit = transfers.find(
    (t) => t.account === input.operatorId && t.amount > 0
  )
  if (!credit || credit.amount < input.minTinybars) {
    return { ok: false, reason: 'no_credit' }
  }

  return {
    ok: true,
    payerAccountId,
    amountTinybars: credit.amount,
  }
}

type MirrorTransactionsResponse = {
  transactions?: MirrorTransaction[]
}

export async function verifyHopPaymentOnce(
  txId: string,
  operatorId: string,
  minTinybars: number,
  network?: import('./env.js').HederaNet
): Promise<AssessPaymentResult> {
  const res = await mirrorGet(mirrorTransactionQueryPath(txId), network)
  if (!res.ok) {
    return { ok: false, reason: 'not_success' }
  }
  const data = (await res.json()) as MirrorTransactionsResponse
  const tx = data.transactions?.[0]
  if (!tx) {
    return { ok: false, reason: 'not_success' }
  }
  return assessPayment(tx, { operatorId, minTinybars })
}

export async function verifyHopPayment(
  txId: string,
  operatorId: string,
  minTinybars = hopPriceTinybars(),
  maxAttempts = 24,
  delayMs = 2500,
  network?: import('./env.js').HederaNet
): Promise<AssessPaymentResult> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = await verifyHopPaymentOnce(
      txId,
      operatorId,
      minTinybars,
      network
    )
    if (result.ok) return result
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs))
    }
  }
  return verifyHopPaymentOnce(txId, operatorId, minTinybars, network)
}

type MirrorTopicMessage = {
  message: string
  sequence_number?: number
}

type MirrorMessagesResponse = {
  messages?: MirrorTopicMessage[]
  links?: { next?: string | null }
}

/** Scan decoded topic messages for a prior earn entry (pure). */
export function findEarnInMessages(
  messages: MirrorTopicMessage[],
  hopId: string
): TransactionEntry | null {
  for (const msg of messages) {
    try {
      const decoded = Buffer.from(msg.message, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded) as TransactionEntry
      if (parsed.type === 'earn' && parsed.hopId === hopId) {
        return parsed
      }
    } catch {
      continue
    }
  }
  return null
}

/** Paginate topic messages until hopId earn is found or pages are exhausted. */
export async function findEarnByHopId(
  hopId: string,
  topicId: string,
  network?: import('./env.js').HederaNet
): Promise<TransactionEntry | null> {
  const topicPath = encodeURIComponent(topicId)
  const net = network ?? hederaNetwork()
  let url: string | null =
    `${mirrorApiBase(net)}/topics/${topicPath}/messages?limit=100&order=desc`

  while (url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const data = (await res.json()) as MirrorMessagesResponse
    const hit = findEarnInMessages(data.messages ?? [], hopId)
    if (hit) return hit
    const next = data.links?.next
    url = next
      ? next.startsWith('http')
        ? next
        : `${mirrorApiBase(net)}${next}`
      : null
  }
  return null
}