/**
 * Live x402 smoke test: settle HBAR via facilitator, mirror-verify, reject replay.
 *
 * Usage (from frontend/library):
 *   npm run hedera:pay-verify
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrivateKey } from '@hiero-ledger/sdk'
import { x402Client } from '@x402/core/client'
import { encodePaymentSignatureHeader, x402HTTPClient } from '@x402/core/http'
import { createClientHederaSigner } from '@x402/hedera'
import { ExactHederaScheme } from '@x402/hedera/exact/client'
import {
  hashscanBase,
  hederaNetwork,
  loadLibraryEnv,
  requireEnv,
} from './env.js'
import {
  hopPriceTinybars,
  normalizeTransactionId,
  verifyHopPayment,
} from './payment.js'
import { ensureStagingFunded } from './staging-fund.js'
import {
  createHopPaymentRequired,
  hederaCaip2Network,
  settleHopPayment,
} from './x402.js'

loadLibraryEnv()

const stagingPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '.staging-account.json'
)

type StagingFile = { accountId: string; privateKey: string }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function pollMirrorVerify(
  txId: string,
  operatorId: string
): Promise<void> {
  for (let i = 0; i < 24; i++) {
    const result = await verifyHopPayment(txId, operatorId)
    if (result.ok) {
      console.log(
        `Mirror verified payer=${result.payerAccountId} credit=${result.amountTinybars} tinybars`
      )
      return
    }
    await sleep(2500)
  }
  throw new Error('mirror verifyHopPayment did not succeed within timeout')
}

async function main(): Promise<void> {
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const network = hederaNetwork()
  if (!fs.existsSync(stagingPath)) {
    throw new Error(
      'Missing hedera/.staging-account.json — run a one-time staging setup or hedera:pay-verify prerequisites'
    )
  }
  const staging = JSON.parse(
    fs.readFileSync(stagingPath, 'utf8')
  ) as StagingFile

  await ensureStagingFunded(
    operatorId,
    staging.accountId,
    hopPriceTinybars()
  )

  const signer = createClientHederaSigner(
    staging.accountId,
    PrivateKey.fromStringECDSA(staging.privateKey),
    { network: hederaCaip2Network() }
  )
  const core = new x402Client()
    .setSpendControls(false)
    .register('hedera:*', new ExactHederaScheme(signer))
  const http = new x402HTTPClient(core)

  const paymentRequired = await createHopPaymentRequired(
    'https://alexandria-library/api/hop/pay-verify'
  )
  const accept = paymentRequired.accepts[0]
  if (!accept) throw new Error('no payment accepts in requirements')

  const paymentPayload = await http.createPaymentPayload(paymentRequired)
  const header = encodePaymentSignatureHeader(paymentPayload)

  const settled = await settleHopPayment(header)
  if (!settled.ok) {
    throw new Error(`settle failed: ${settled.reason}`)
  }

  const mirrorId = normalizeTransactionId(settled.transactionId)
  console.log(`Settled tx: ${settled.transactionId}`)
  console.log(
    `HashScan: ${hashscanBase(network)}/transaction/${mirrorId}`
  )

  await pollMirrorVerify(settled.transactionId, operatorId)

  const replay = await settleHopPayment(header)
  if (replay.ok) {
    throw new Error('expected facilitator replay protection to reject reuse')
  }

  console.log(`Replay rejected: ${replay.reason}`)
  console.log('\nPASS  hop payment\n')
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  hop payment\n${msg}`)
  process.exit(1)
})