import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server'
import { decodePaymentSignatureHeader } from '@x402/core/http'
import type { PaymentRequired } from '@x402/core/types'
import { ExactHederaScheme } from '@x402/hedera/exact/server'
import { HBAR_ASSET_ID, HEDERA_TESTNET_CAIP2 } from '@x402/hedera'
import { hopPriceTinybars } from './payment.js'
import { hederaNetwork, loadLibraryEnv, type HederaNet } from './env.js'
import {
  facilitatorUrlForNetwork,
  hederaCaip2ForNetwork,
  hederaNetFromCaip2,
  listHederaProfiles,
} from './profiles.js'

const X402_VERSION = 2
const MAX_TIMEOUT_SECONDS = 180

const resourceServerByNetwork = new Map<
  HederaNet,
  Promise<x402ResourceServer>
>()

export function hederaCaip2Network(): `${string}:${string}` {
  return hederaCaip2ForNetwork(hederaNetwork())
}

export function facilitatorUrl(): string {
  return facilitatorUrlForNetwork(hederaNetwork())
}

async function getResourceServer(network: HederaNet): Promise<x402ResourceServer> {
  let pending = resourceServerByNetwork.get(network)
  if (!pending) {
    pending = (async () => {
      loadLibraryEnv()
      const facilitator = new HTTPFacilitatorClient({
        url: facilitatorUrlForNetwork(network),
      })
      const server = new x402ResourceServer(facilitator)
      const caip2 = hederaCaip2ForNetwork(network)
      server.register(caip2, new ExactHederaScheme())
      await server.initialize()
      return server
    })()
    resourceServerByNetwork.set(network, pending)
  }
  return pending
}

/** Clear cached resource servers (tests). */
export function resetX402ResourceServers(): void {
  resourceServerByNetwork.clear()
}

export type HopSettlementOk = {
  ok: true
  transactionId: string
  payer: string
  network: HederaNet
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
  const profiles = listHederaProfiles()
  if (profiles.length === 0) {
    throw new Error('No Hedera profiles configured')
  }

  const amount = String(amountTinybars)
  const acceptChunks: Awaited<
    ReturnType<x402ResourceServer['buildPaymentRequirementsFromOptions']>
  > = []

  for (const profile of profiles) {
    const server = await getResourceServer(profile.network)
    const built = await server.buildPaymentRequirementsFromOptions(
      [
        {
          scheme: 'exact',
          network: profile.caip2,
          payTo: profile.operatorId,
          price: { amount, asset: HBAR_ASSET_ID },
          maxTimeoutSeconds: MAX_TIMEOUT_SECONDS,
          extra: {},
        },
      ],
      {}
    )
    acceptChunks.push(...built)
  }

  const primaryServer = await getResourceServer(profiles[0].network)
  return primaryServer.createPaymentRequiredResponse(
    acceptChunks,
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
    const acceptedNetwork =
      paymentPayload.accepted?.network ?? HEDERA_TESTNET_CAIP2
    const network = hederaNetFromCaip2(String(acceptedNetwork))
    const server = await getResourceServer(network)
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
    return { ok: true, transactionId, payer, network }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, reason: msg }
  }
}

export { X402_VERSION, HBAR_ASSET_ID }