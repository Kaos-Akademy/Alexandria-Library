import { hederaNetwork, mirrorApiBase } from './env.js'
import { normalizeTransactionId } from './payment.js'

type MirrorTransfer = { account: string; amount: number }

type MirrorTx = {
  result?: string
  transfers?: MirrorTransfer[]
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/** Polls mirror until a specific transfer transaction succeeds with expected HBAR movement. */
export async function waitForInferenceTransactionOnMirror(input: {
  inferenceTransactionId: string
  operatorId: string
  payeeAccountId: string
  tinybars: number
  attempts?: number
  delayMs?: number
}): Promise<void> {
  const {
    inferenceTransactionId,
    operatorId,
    payeeAccountId,
    tinybars,
    attempts = 25,
    delayMs = 2000,
  } = input

  const pathId = encodeURIComponent(
    normalizeTransactionId(inferenceTransactionId)
  )
  const url = `${mirrorApiBase(hederaNetwork())}/transactions/${pathId}`

  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as { transactions?: MirrorTx[] }
      const tx = data.transactions?.[0]
      if (tx?.result === 'SUCCESS' && tx.transfers) {
        if (operatorId === payeeAccountId) {
          return
        }
        {
          const debit = tx.transfers.find(
            (t) => t.account === operatorId && t.amount === -tinybars
          )
          const credit = tx.transfers.find(
            (t) => t.account === payeeAccountId && t.amount === tinybars
          )
          if (debit && credit) return
        }
      }
    }
    await sleep(delayMs)
  }
  throw new Error('inference transfer not found on mirror')
}

/** @deprecated prefer waitForInferenceTransactionOnMirror when tx id is known */
export async function waitForInferenceTransferOnMirror(input: {
  operatorId: string
  payeeAccountId: string
  tinybars: number
  attempts?: number
  delayMs?: number
}): Promise<string> {
  const {
    operatorId,
    payeeAccountId,
    tinybars,
    attempts = 25,
    delayMs = 2000,
  } = input
  const accountPath = encodeURIComponent(operatorId)
  const url = `${mirrorApiBase(hederaNetwork())}/accounts/${accountPath}/transactions?limit=25&order=desc`

  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as {
        transactions?: (MirrorTx & { transaction_id?: string })[]
      }
      for (const tx of data.transactions ?? []) {
        if (tx.result !== 'SUCCESS' || !tx.transfers) continue
        const debit = tx.transfers.find(
          (t) => t.account === operatorId && t.amount === -tinybars
        )
        const credit = tx.transfers.find(
          (t) => t.account === payeeAccountId && t.amount === tinybars
        )
        if (debit && credit && tx.transaction_id) {
          return tx.transaction_id
        }
      }
    }
    await sleep(delayMs)
  }
  throw new Error('inference transfer not found on mirror')
}