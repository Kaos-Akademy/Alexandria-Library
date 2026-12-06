/**
 * Create or print the gitignored mainnet test payer (not operator / payee).
 *
 *   npm run hedera:create-mainnet-payer
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AccountCreateTransaction,
  Hbar,
  PrivateKey,
  Status,
} from '@hiero-ledger/sdk'
import {
  hederaNetwork,
  loadLibraryEnv,
  requireEnv,
} from './env.js'
import { createHederaClient } from './profiles.js'

loadLibraryEnv()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const payerPath = path.join(__dirname, '.mainnet-payer.json')

type PayerFile = { accountId: string; privateKey: string }

async function main(): Promise<void> {
  if (hederaNetwork() !== 'mainnet') {
    throw new Error('Set HEDERA_NETWORK=mainnet and mainnet operator env')
  }
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const payee = process.env.HOP_INFERENCE_PAYEE?.trim()
  if (payee && payee === operatorId) {
    throw new Error('HOP_INFERENCE_PAYEE must differ from operator')
  }

  if (fs.existsSync(payerPath)) {
    const existing = JSON.parse(
      fs.readFileSync(payerPath, 'utf8')
    ) as PayerFile
    console.log(`Mainnet test payer already exists: ${existing.accountId}`)
    console.log(`Fund this account (not operator ${operatorId} or payee ${payee ?? 'n/a'}).`)
    console.log(`Suggested: 2 HBAR for several prod hop tests (~0.1 HBAR each + fees).`)
    return
  }

  const payerKey = PrivateKey.generateECDSA()
  const client = createHederaClient()
  let accountId: string
  try {
    const tx = await new AccountCreateTransaction()
      .setKey(payerKey.publicKey)
      .setInitialBalance(Hbar.fromTinybars(1))
      .execute(client)
    const receipt = await tx.getReceipt(client)
    if (receipt.status !== Status.Success || !receipt.accountId) {
      throw new Error(`AccountCreate failed: ${receipt.status}`)
    }
    accountId = receipt.accountId.toString()
  } finally {
    client.close()
  }

  const hex = payerKey.toStringRaw()
  const record: PayerFile = {
    accountId,
    privateKey: hex.startsWith('0x') ? hex : `0x${hex}`,
  }
  fs.writeFileSync(payerPath, `${JSON.stringify(record, null, 2)}\n`)
  console.log(`Created mainnet test payer: ${accountId}`)
  console.log(`Saved private key to hedera/.mainnet-payer.json (gitignored).`)
  console.log(`\nFund ${accountId} on mainnet — suggest at least 2 HBAR for paid prod hops.`)
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})