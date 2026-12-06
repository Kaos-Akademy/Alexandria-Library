import type { TransactionEntry } from '../../../hedera/ledger'
import type { HederaNet } from '../../../hedera/env'
import { tinybarsToHbarString } from '../../../hedera/payment'

export async function writeCatalogLedger(
  writeLedgerPair: (
    earn: TransactionEntry,
    spend: TransactionEntry,
    network?: HederaNet
  ) => Promise<{ earnSequence: string; spendSequence: string }>,
  input: {
    hopId: string
    operatorId: string
    inferencePayeeAccountId: string
    payerAccountId: string
    earnTinybars: number
    inferenceCostTinybars: number
    docIds: string[]
    flowDocId?: string
    network?: HederaNet
    payInference?: (
      hopId: string,
      network?: HederaNet
    ) => Promise<
      | { ok: true; transactionId: string }
      | { ok: false; reason: string }
    >
  }
): Promise<
  | {
      ok: true
      earnSequence: string
      spendSequence: string
      inferenceTransactionId: string | null
    }
  | { ok: false; reason: string }
> {
  const now = new Date().toISOString()
  const earnEntry: TransactionEntry = {
    type: 'earn',
    hopId: input.hopId,
    timestamp: now,
    agentId: input.operatorId,
    amount: input.earnTinybars,
    hbar: tinybarsToHbarString(input.earnTinybars),
    counterparty: input.payerAccountId,
    flowDocId: input.flowDocId ?? input.docIds[0],
    docIds: input.docIds,
  }

  let inferenceTransactionId: string | null = null
  if (input.inferenceCostTinybars > 0 && input.payInference) {
    const inferencePaid = await input.payInference(
      input.hopId,
      input.network
    )
    if (!inferencePaid.ok) {
      return { ok: false, reason: inferencePaid.reason }
    }
    inferenceTransactionId = inferencePaid.transactionId
  }

  const spendEntry: TransactionEntry = {
    type: 'spend',
    hopId: input.hopId,
    timestamp: now,
    agentId: input.operatorId,
    amount: input.inferenceCostTinybars,
    hbar: tinybarsToHbarString(input.inferenceCostTinybars),
    counterparty: input.inferencePayeeAccountId,
    flowDocId: input.flowDocId ?? input.docIds[0],
    docIds: input.docIds,
  }

  const { earnSequence, spendSequence } = await writeLedgerPair(
    earnEntry,
    spendEntry,
    input.network
  )

  return {
    ok: true,
    earnSequence,
    spendSequence,
    inferenceTransactionId,
  }
}