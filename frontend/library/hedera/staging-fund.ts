import { Hbar, Status, TransferTransaction } from '@hiero-ledger/sdk'
import { createHederaClient } from './profiles.js'

export async function ensureStagingFunded(
  operatorId: string,
  stagingAccountId: string,
  minTinybars: number
): Promise<void> {
  const res = await fetch(
    `https://testnet.mirrornode.hedera.com/api/v1/accounts/${encodeURIComponent(stagingAccountId)}`,
    { headers: { Accept: 'application/json' } }
  )
  if (!res.ok) return
  const data = (await res.json()) as { balance?: { balance?: number } }
  const balance = data.balance?.balance ?? 0
  const needed = minTinybars * 10
  if (balance >= needed) return

  const topUp = Math.max(needed - balance + 10_000_000, 50_000_000)
  const client = createHederaClient()
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(stagingAccountId, Hbar.fromTinybars(topUp))
      .addHbarTransfer(operatorId, Hbar.fromTinybars(-topUp))
      .execute(client)
    const receipt = await tx.getReceipt(client)
    if (receipt.status !== Status.Success) {
      throw new Error(`staging top-up failed: ${receipt.status.toString()}`)
    }
    console.log(`Topped up staging ${stagingAccountId} with ${topUp} tinybars`)
  } finally {
    client.close()
  }
}