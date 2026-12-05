import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server'
import { decodePaymentSignatureHeader } from '@x402/core/http'
import type { PaymentRequired } from '@x402/core/types'
import { ExactHederaScheme } from '@x402/hedera/exact/server'
import {
  HBAR_ASSET_ID,
  HEDERA_MAINNET_CAIP2,
  HEDERA_TESTNET_CAIP2,
} from '@x402/hedera'
import { hopPriceTinybars } from './payment.js'
import { hederaNetwork, loadLibraryEnv, requireEnv } from './env.js'

const X402_VERSION = 2
const MAX_TIMEOUT_SECONDS = 180

let resourceServerPromise: Promise<x402ResourceServer> | null = null

export function hederaCaip2Network(): `${string}:${string}` {
  const net = hederaNetwork()
  if (net === 'mainnet') return HEDERA_MAINNET_CAIP2
  return HEDERA_TESTNET_CAIP2
}

const X402_FACILITATOR_TESTNET = 'https://x402.org/facilitator'
const X402_FACILITATOR_MAINNET = 'https://api.blocky402.com'

export function facilitatorUrl(): string {
  const explicit = process.env.X402_FACILITATOR_URL?.trim()
  if (explicit) return explicit
  return hederaNetwork() === 'mainnet'
    ? X402_FACILITATOR_MAINNET
    : X402_FACILITATOR_TESTNET
}

async function getResourceServer(): Promise<x402ResourceServer> {
  if (!resourceServerPromise) {
    resourceServerPromise = (async () => {
      loadLibraryEnv()
      const facilitator = new HTTPFacilitatorClient({ url: facilitatorUrl() })
      const server = new x402ResourceServer(facilitator)
      const network = hederaCaip2Network()
      server.register(network, new ExactHederaScheme())
      await server.initialize()
      return server
    })()
  }
  return resourceServerPromise
}

export type HopSettlementOk = {
  ok: true
  transactionId: string
  payer: string
}

export type HopSettlementFail = {
  ok: false
  reason: string
}

export async function createHopPaymentRequired(
  resourceUrl: string,
  amountTinybars: number = hopPriceTinybars(),
  description = 'Alexandria paid hop — Hedera x402 exact scheme (native HBAR)'
): Promise<PaymentRequired> {
  loadLibraryEnv()
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const network = hederaCaip2Network()
  const amount = String(amountTinybars)
  const server = await getResourceServer()

  const accepts = await server.buildPaymentRequirementsFromOptions(
    [
      {
        scheme: 'exact',
        network,
        payTo: operatorId,
        price: { amount, asset: HBAR_ASSET_ID },
        maxTimeoutSeconds: MAX_TIMEOUT_SECONDS,
        extra: {},
      },
    ],
    {}
  )

  return server.createPaymentRequiredResponse(
    accepts,
    {
      url: resourceUrl,
      description,
      mimeType: 'application/json',
    },
    'Payment required — Hedera x402 exact scheme'
  )
}

export async function settleHopPayment(
  paymentHeader: string
): Promise<HopSettlementOk | HopSettlementFail> {
  try {
    const paymentPayload = decodePaymentSignatureHeader(paymentHeader)
    const server = await getResourceServer()
    const settle = await server.settlePayment(
      paymentPayload,
      paymentPayload.accepted
    )
    if (!settle.success) {
      return {
        ok: false,
        reason: settle.errorReason ?? settle.errorMessage ?? 'settle_failed',
      }
    }
    const transactionId = settle.transaction
    const payer = settle.payer
    if (!transactionId || !payer) {
      return { ok: false, reason: 'incomplete_settlement' }
    }
    return { ok: true, transactionId, payer }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, reason: msg }
  }
}

export { X402_VERSION, HBAR_ASSET_ID }