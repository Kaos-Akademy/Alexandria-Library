import {
  AccountId,
  Hbar,
  Status,
  TransferTransaction,
} from '@hiero-ledger/sdk'
import { createHederaClient, requireEnv } from './env.js'
import { hopInferenceCostTinybars, hopInferencePayeeAccountId } from './payment.js'

export type InferencePaymentResult =
  | { ok: true; transactionId: string }
  | { ok: false; reason: string }

/**
 * Sends HBAR from the operator to the inference payee (real on-chain spend).
 */
export async function payHopInference(
  hopId: string
): Promise<InferencePaymentResult> {
  const payee = hopInferencePayeeAccountId()
  const tinybars = hopInferenceCostTinybars()
  void hopId

  const client = createHederaClient()
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(
        AccountId.fromString(requireEnv('HEDERA_OPERATOR_ID')),
        Hbar.fromTinybars(-tinybars)
      )
      .addHbarTransfer(AccountId.fromString(payee), Hbar.fromTinybars(tinybars))
      .execute(client)

    const receipt = await tx.getReceipt(client)
    if (receipt.status !== Status.Success) {
      return {
        ok: false,
        reason: `inference_transfer_${receipt.status.toString()}`,
      }
    }
    return { ok: true, transactionId: tx.transactionId.toString() }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, reason: msg }
  } finally {
    client.close()
  }
}